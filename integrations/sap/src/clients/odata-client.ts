/**
 * SAP OData Client
 * Handles OData v2/v4 API calls to SAP systems
 */

import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import { parseString } from 'xml2js';
import { promisify } from 'util';
import pRetry from 'p-retry';
import { SAPConnectionConfig, SAPAuthConfig, SyncError } from '../config/types';
import { Logger } from '../utils/logger';

const parseXml = promisify(parseString);

export interface ODataResponse<T = any> {
  d?: {
    results?: T[];
    __count?: string;
    __next?: string;
  } & T;
  value?: T[];
  '@odata.count'?: number;
  '@odata.nextLink'?: string;
}

export interface ODataQueryOptions {
  $select?: string;
  $filter?: string;
  $expand?: string;
  $orderby?: string;
  $top?: number;
  $skip?: number;
  $count?: boolean;
  $format?: 'json' | 'xml';
  custom?: Record<string, string>;
}

export class SAPODataClient {
  private client: AxiosInstance;
  private config: SAPConnectionConfig;
  private logger: Logger;
  private csrfToken?: string;
  private cookies: string[] = [];

  constructor(config: SAPConnectionConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.client = this.createClient();
  }

  private createClient(): AxiosInstance {
    const client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: 30000,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor for authentication
    client.interceptors.request.use(
      async (config) => {
        await this.ensureAuthenticated();
        
        if (this.config.authentication.type === 'BASIC') {
          config.auth = {
            username: this.config.authentication.username!,
            password: this.config.authentication.password!,
          };
        } else if (this.config.authentication.type === 'OAUTH2') {
          config.headers['Authorization'] = `Bearer ${this.config.authentication.accessToken}`;
        }

        // Add CSRF token for write operations
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(config.method?.toUpperCase() || '')) {
          if (this.csrfToken) {
            config.headers['X-CSRF-Token'] = this.csrfToken;
          }
          if (this.cookies.length > 0) {
            config.headers['Cookie'] = this.cookies.join('; ');
          }
        }

        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor for error handling
    client.interceptors.response.use(
      (response) => response,
      async (error) => {
        if (error.response?.status === 403 && error.response?.headers?.['x-csrf-token'] === 'Required') {
          // CSRF token expired, refresh and retry
          await this.fetchCsrfToken();
          return this.client.request(error.config);
        }
        throw error;
      }
    );

    return client;
  }

  private async ensureAuthenticated(): Promise<void> {
    if (this.config.authentication.type === 'OAUTH2') {
      const now = new Date();
      const expiry = this.config.authentication.tokenExpiry;
      
      if (!this.config.authentication.accessToken || (expiry && expiry <= now)) {
        await this.refreshOAuthToken();
      }
    }
  }

  private async refreshOAuthToken(): Promise<void> {
    const auth = this.config.authentication;
    
    if (!auth.tokenUrl || !auth.clientId || !auth.clientSecret) {
      throw new Error('OAuth2 configuration incomplete');
    }

    try {
      const params = new URLSearchParams();
      
      if (auth.refreshToken) {
        params.append('grant_type', 'refresh_token');
        params.append('refresh_token', auth.refreshToken);
      } else {
        params.append('grant_type', 'client_credentials');
      }
      
      params.append('client_id', auth.clientId);
      params.append('client_secret', auth.clientSecret);
      
      if (auth.scope) {
        params.append('scope', auth.scope);
      }

      const response = await axios.post(auth.tokenUrl, params, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });

      auth.accessToken = response.data.access_token;
      auth.refreshToken = response.data.refresh_token || auth.refreshToken;
      auth.tokenExpiry = new Date(Date.now() + (response.data.expires_in - 60) * 1000);

      this.logger.info('OAuth token refreshed successfully');
    } catch (error) {
      this.logger.error('Failed to refresh OAuth token', error);
      throw error;
    }
  }

  async fetchCsrfToken(): Promise<void> {
    try {
      const response = await this.client.get('/', {
        headers: {
          'X-CSRF-Token': 'Fetch',
        },
      });

      this.csrfToken = response.headers['x-csrf-token'];
      
      // Store cookies for session
      const setCookie = response.headers['set-cookie'];
      if (setCookie) {
        this.cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
      }

      this.logger.debug('CSRF token fetched successfully');
    } catch (error) {
      this.logger.error('Failed to fetch CSRF token', error);
      throw error;
    }
  }

  /**
   * Execute OData GET request
   */
  async get<T = any>(
    entitySet: string,
    options?: ODataQueryOptions
  ): Promise<ODataResponse<T>> {
    const url = this.buildUrl(entitySet, options);
    
    return pRetry(
      async () => {
        const response = await this.client.get<ODataResponse<T>>(url);
        return response.data;
      },
      {
        retries: this.config.errorHandling.maxRetries,
        onFailedAttempt: (error) => {
          this.logger.warn(`OData GET attempt ${error.attemptNumber} failed: ${error.message}`);
        },
      }
    );
  }

  /**
   * Execute OData GET request for a single entity by key
   */
  async getById<T = any>(
    entitySet: string,
    key: string | Record<string, any>,
    options?: ODataQueryOptions
  ): Promise<T> {
    const keyString = typeof key === 'string' ? `'${key}'` : this.buildKeyString(key);
    const url = this.buildUrl(`${entitySet}(${keyString})`, options);
    
    return pRetry(
      async () => {
        const response = await this.client.get<ODataResponse<T>>(url);
        return response.data.d || response.data as unknown as T;
      },
      {
        retries: this.config.errorHandling.maxRetries,
      }
    );
  }

  /**
   * Execute OData POST request (Create)
   */
  async create<T = any>(entitySet: string, data: any): Promise<T> {
    await this.fetchCsrfToken();
    
    return pRetry(
      async () => {
        const response = await this.client.post<ODataResponse<T>>(entitySet, data);
        return response.data.d || response.data as unknown as T;
      },
      {
        retries: this.config.errorHandling.maxRetries,
      }
    );
  }

  /**
   * Execute OData PUT/PATCH request (Update)
   */
  async update<T = any>(
    entitySet: string,
    key: string | Record<string, any>,
    data: any,
    method: 'PUT' | 'PATCH' = 'PATCH'
  ): Promise<T> {
    await this.fetchCsrfToken();
    
    const keyString = typeof key === 'string' ? `'${key}'` : this.buildKeyString(key);
    const url = `${entitySet}(${keyString})`;
    
    return pRetry(
      async () => {
        const response = method === 'PUT'
          ? await this.client.put<ODataResponse<T>>(url, data)
          : await this.client.patch<ODataResponse<T>>(url, data);
        return response.data.d || response.data as unknown as T;
      },
      {
        retries: this.config.errorHandling.maxRetries,
      }
    );
  }

  /**
   * Execute OData DELETE request
   */
  async delete(entitySet: string, key: string | Record<string, any>): Promise<void> {
    await this.fetchCsrfToken();
    
    const keyString = typeof key === 'string' ? `'${key}'` : this.buildKeyString(key);
    const url = `${entitySet}(${keyString})`;
    
    await pRetry(
      async () => {
        await this.client.delete(url);
      },
      {
        retries: this.config.errorHandling.maxRetries,
      }
    );
  }

  /**
   * Execute batch request
   */
  async batch(requests: BatchRequest[]): Promise<BatchResponse[]> {
    await this.fetchCsrfToken();
    
    const boundary = `batch_${Date.now()}`;
    const batchBody = this.buildBatchBody(requests, boundary);
    
    const response = await this.client.post('$batch', batchBody, {
      headers: {
        'Content-Type': `multipart/mixed; boundary=${boundary}`,
      },
    });

    return this.parseBatchResponse(response.data);
  }

  /**
   * Get all records with pagination handling
   */
  async getAll<T = any>(
    entitySet: string,
    options?: ODataQueryOptions
  ): Promise<T[]> {
    const allRecords: T[] = [];
    let nextLink: string | undefined;
    
    do {
      const response = nextLink
        ? await this.client.get<ODataResponse<T>>(nextLink).then(r => r.data)
        : await this.get<T>(entitySet, options);
      
      const records = response.d?.results || response.value || [];
      allRecords.push(...records);
      
      nextLink = response.d?.__next || response['@odata.nextLink'];
    } while (nextLink);
    
    return allRecords;
  }

  private buildUrl(entitySet: string, options?: ODataQueryOptions): string {
    if (!options) return entitySet;
    
    const params = new URLSearchParams();
    
    if (options.$select) params.append('$select', options.$select);
    if (options.$filter) params.append('$filter', options.$filter);
    if (options.$expand) params.append('$expand', options.$expand);
    if (options.$orderby) params.append('$orderby', options.$orderby);
    if (options.$top) params.append('$top', options.$top.toString());
    if (options.$skip) params.append('$skip', options.$skip.toString());
    if (options.$count) params.append('$count', 'true');
    if (options.$format) params.append('$format', options.$format);
    
    if (options.custom) {
      Object.entries(options.custom).forEach(([key, value]) => {
        params.append(key, value);
      });
    }
    
    const queryString = params.toString();
    return queryString ? `${entitySet}?${queryString}` : entitySet;
  }

  private buildKeyString(key: Record<string, any>): string {
    return Object.entries(key)
      .map(([k, v]) => {
        if (typeof v === 'string') return `${k}='${v}'`;
        if (typeof v === 'number') return `${k}=${v}`;
        return `${k}='${v}'`;
      })
      .join(',');
  }

  private buildBatchBody(requests: BatchRequest[], boundary: string): string {
    const parts: string[] = [];
    
    requests.forEach((request, index) => {
      parts.push(`--${boundary}`);
      parts.push('Content-Type: application/http');
      parts.push('Content-Transfer-Encoding: binary');
      parts.push('');
      parts.push(`${request.method} ${request.url} HTTP/1.1`);
      
      if (request.headers) {
        Object.entries(request.headers).forEach(([key, value]) => {
          parts.push(`${key}: ${value}`);
        });
      }
      
      if (request.body) {
        parts.push('Content-Type: application/json');
        parts.push('');
        parts.push(JSON.stringify(request.body));
      } else {
        parts.push('');
      }
    });
    
    parts.push(`--${boundary}--`);
    return parts.join('\r\n');
  }

  private parseBatchResponse(responseBody: string): BatchResponse[] {
    // Simplified batch response parsing
    const responses: BatchResponse[] = [];
    const parts = responseBody.split(/--batch/);
    
    parts.forEach(part => {
      if (part.includes('HTTP/1.1')) {
        const statusMatch = part.match(/HTTP\/1\.1 (\d{3})/);
        const bodyMatch = part.match(/\r\n\r\n({.*})/s);
        
        responses.push({
          status: statusMatch ? parseInt(statusMatch[1]) : 500,
          body: bodyMatch ? JSON.parse(bodyMatch[1]) : null,
        });
      }
    });
    
    return responses;
  }

  /**
   * Test connection
   */
  async testConnection(): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      await this.get('/', { $top: 1 });
      return { success: true, message: 'Connection successful' };
    } catch (error: any) {
      return {
        success: false,
        message: error.message || 'Connection failed',
        details: error.response?.data,
      };
    }
  }
}

export interface BatchRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: any;
}

export interface BatchResponse {
  status: number;
  body: any;
}
