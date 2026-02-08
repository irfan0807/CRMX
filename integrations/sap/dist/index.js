var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  ConsoleLogHandler: () => ConsoleLogHandler,
  DEFAULT_ERROR_HANDLING: () => DEFAULT_ERROR_HANDLING,
  DEFAULT_SYNC_SETTINGS: () => DEFAULT_SYNC_SETTINGS,
  DatabaseLogHandler: () => DatabaseLogHandler,
  EmployeeSyncService: () => EmployeeSyncService,
  FieldMapper: () => FieldMapper,
  Logger: () => Logger,
  SAPConnector: () => SAPConnector,
  SAPODataClient: () => SAPODataClient,
  createSAPConnector: () => createSAPConnector
});
module.exports = __toCommonJS(index_exports);

// src/config/types.ts
var DEFAULT_SYNC_SETTINGS = {
  direction: "SAP_TO_CRM",
  schedule: {
    enabled: false,
    cron: "0 2 * * *",
    // Daily at 2 AM
    timezone: "UTC"
  },
  realTimeSync: false,
  batchSize: 100,
  maxRetries: 3,
  retryDelayMs: 5e3,
  conflictResolution: "SAP_WINS",
  deltaSync: true
};
var DEFAULT_ERROR_HANDLING = {
  maxRetries: 3,
  retryDelayMs: 5e3,
  exponentialBackoff: true,
  notifyOnError: true,
  notificationEmails: [],
  logErrors: true,
  logLevel: "ERROR",
  skipOnError: false,
  quarantineErrors: true
};

// src/clients/odata-client.ts
var import_axios = __toESM(require("axios"));
var import_xml2js = require("xml2js");
var import_util = require("util");
var import_p_retry = __toESM(require("p-retry"));
var parseXml = (0, import_util.promisify)(import_xml2js.parseString);
var SAPODataClient = class {
  client;
  config;
  logger;
  csrfToken;
  cookies = [];
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.client = this.createClient();
  }
  createClient() {
    const client = import_axios.default.create({
      baseURL: this.config.baseUrl,
      timeout: 3e4,
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json"
      }
    });
    client.interceptors.request.use(
      async (config) => {
        var _a;
        await this.ensureAuthenticated();
        if (this.config.authentication.type === "BASIC") {
          config.auth = {
            username: this.config.authentication.username,
            password: this.config.authentication.password
          };
        } else if (this.config.authentication.type === "OAUTH2") {
          config.headers["Authorization"] = `Bearer ${this.config.authentication.accessToken}`;
        }
        if (["POST", "PUT", "PATCH", "DELETE"].includes(((_a = config.method) == null ? void 0 : _a.toUpperCase()) || "")) {
          if (this.csrfToken) {
            config.headers["X-CSRF-Token"] = this.csrfToken;
          }
          if (this.cookies.length > 0) {
            config.headers["Cookie"] = this.cookies.join("; ");
          }
        }
        return config;
      },
      (error) => Promise.reject(error)
    );
    client.interceptors.response.use(
      (response) => response,
      async (error) => {
        var _a, _b, _c;
        if (((_a = error.response) == null ? void 0 : _a.status) === 403 && ((_c = (_b = error.response) == null ? void 0 : _b.headers) == null ? void 0 : _c["x-csrf-token"]) === "Required") {
          await this.fetchCsrfToken();
          return this.client.request(error.config);
        }
        throw error;
      }
    );
    return client;
  }
  async ensureAuthenticated() {
    if (this.config.authentication.type === "OAUTH2") {
      const now = /* @__PURE__ */ new Date();
      const expiry = this.config.authentication.tokenExpiry;
      if (!this.config.authentication.accessToken || expiry && expiry <= now) {
        await this.refreshOAuthToken();
      }
    }
  }
  async refreshOAuthToken() {
    const auth = this.config.authentication;
    if (!auth.tokenUrl || !auth.clientId || !auth.clientSecret) {
      throw new Error("OAuth2 configuration incomplete");
    }
    try {
      const params = new URLSearchParams();
      if (auth.refreshToken) {
        params.append("grant_type", "refresh_token");
        params.append("refresh_token", auth.refreshToken);
      } else {
        params.append("grant_type", "client_credentials");
      }
      params.append("client_id", auth.clientId);
      params.append("client_secret", auth.clientSecret);
      if (auth.scope) {
        params.append("scope", auth.scope);
      }
      const response = await import_axios.default.post(auth.tokenUrl, params, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" }
      });
      auth.accessToken = response.data.access_token;
      auth.refreshToken = response.data.refresh_token || auth.refreshToken;
      auth.tokenExpiry = new Date(Date.now() + (response.data.expires_in - 60) * 1e3);
      this.logger.info("OAuth token refreshed successfully");
    } catch (error) {
      this.logger.error("Failed to refresh OAuth token", error);
      throw error;
    }
  }
  async fetchCsrfToken() {
    try {
      const response = await this.client.get("/", {
        headers: {
          "X-CSRF-Token": "Fetch"
        }
      });
      this.csrfToken = response.headers["x-csrf-token"];
      const setCookie = response.headers["set-cookie"];
      if (setCookie) {
        this.cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
      }
      this.logger.debug("CSRF token fetched successfully");
    } catch (error) {
      this.logger.error("Failed to fetch CSRF token", error);
      throw error;
    }
  }
  /**
   * Execute OData GET request
   */
  async get(entitySet, options) {
    const url = this.buildUrl(entitySet, options);
    return (0, import_p_retry.default)(
      async () => {
        const response = await this.client.get(url);
        return response.data;
      },
      {
        retries: this.config.errorHandling.maxRetries,
        onFailedAttempt: (error) => {
          this.logger.warn(`OData GET attempt ${error.attemptNumber} failed: ${error.message}`);
        }
      }
    );
  }
  /**
   * Execute OData GET request for a single entity by key
   */
  async getById(entitySet, key, options) {
    const keyString = typeof key === "string" ? `'${key}'` : this.buildKeyString(key);
    const url = this.buildUrl(`${entitySet}(${keyString})`, options);
    return (0, import_p_retry.default)(
      async () => {
        const response = await this.client.get(url);
        return response.data.d || response.data;
      },
      {
        retries: this.config.errorHandling.maxRetries
      }
    );
  }
  /**
   * Execute OData POST request (Create)
   */
  async create(entitySet, data) {
    await this.fetchCsrfToken();
    return (0, import_p_retry.default)(
      async () => {
        const response = await this.client.post(entitySet, data);
        return response.data.d || response.data;
      },
      {
        retries: this.config.errorHandling.maxRetries
      }
    );
  }
  /**
   * Execute OData PUT/PATCH request (Update)
   */
  async update(entitySet, key, data, method = "PATCH") {
    await this.fetchCsrfToken();
    const keyString = typeof key === "string" ? `'${key}'` : this.buildKeyString(key);
    const url = `${entitySet}(${keyString})`;
    return (0, import_p_retry.default)(
      async () => {
        const response = method === "PUT" ? await this.client.put(url, data) : await this.client.patch(url, data);
        return response.data.d || response.data;
      },
      {
        retries: this.config.errorHandling.maxRetries
      }
    );
  }
  /**
   * Execute OData DELETE request
   */
  async delete(entitySet, key) {
    await this.fetchCsrfToken();
    const keyString = typeof key === "string" ? `'${key}'` : this.buildKeyString(key);
    const url = `${entitySet}(${keyString})`;
    await (0, import_p_retry.default)(
      async () => {
        await this.client.delete(url);
      },
      {
        retries: this.config.errorHandling.maxRetries
      }
    );
  }
  /**
   * Execute batch request
   */
  async batch(requests) {
    await this.fetchCsrfToken();
    const boundary = `batch_${Date.now()}`;
    const batchBody = this.buildBatchBody(requests, boundary);
    const response = await this.client.post("$batch", batchBody, {
      headers: {
        "Content-Type": `multipart/mixed; boundary=${boundary}`
      }
    });
    return this.parseBatchResponse(response.data);
  }
  /**
   * Get all records with pagination handling
   */
  async getAll(entitySet, options) {
    var _a, _b;
    const allRecords = [];
    let nextLink;
    do {
      const response = nextLink ? await this.client.get(nextLink).then((r) => r.data) : await this.get(entitySet, options);
      const records = ((_a = response.d) == null ? void 0 : _a.results) || response.value || [];
      allRecords.push(...records);
      nextLink = ((_b = response.d) == null ? void 0 : _b.__next) || response["@odata.nextLink"];
    } while (nextLink);
    return allRecords;
  }
  buildUrl(entitySet, options) {
    if (!options) return entitySet;
    const params = new URLSearchParams();
    if (options.$select) params.append("$select", options.$select);
    if (options.$filter) params.append("$filter", options.$filter);
    if (options.$expand) params.append("$expand", options.$expand);
    if (options.$orderby) params.append("$orderby", options.$orderby);
    if (options.$top) params.append("$top", options.$top.toString());
    if (options.$skip) params.append("$skip", options.$skip.toString());
    if (options.$count) params.append("$count", "true");
    if (options.$format) params.append("$format", options.$format);
    if (options.custom) {
      Object.entries(options.custom).forEach(([key, value]) => {
        params.append(key, value);
      });
    }
    const queryString = params.toString();
    return queryString ? `${entitySet}?${queryString}` : entitySet;
  }
  buildKeyString(key) {
    return Object.entries(key).map(([k, v]) => {
      if (typeof v === "string") return `${k}='${v}'`;
      if (typeof v === "number") return `${k}=${v}`;
      return `${k}='${v}'`;
    }).join(",");
  }
  buildBatchBody(requests, boundary) {
    const parts = [];
    requests.forEach((request, index) => {
      parts.push(`--${boundary}`);
      parts.push("Content-Type: application/http");
      parts.push("Content-Transfer-Encoding: binary");
      parts.push("");
      parts.push(`${request.method} ${request.url} HTTP/1.1`);
      if (request.headers) {
        Object.entries(request.headers).forEach(([key, value]) => {
          parts.push(`${key}: ${value}`);
        });
      }
      if (request.body) {
        parts.push("Content-Type: application/json");
        parts.push("");
        parts.push(JSON.stringify(request.body));
      } else {
        parts.push("");
      }
    });
    parts.push(`--${boundary}--`);
    return parts.join("\r\n");
  }
  parseBatchResponse(responseBody) {
    const responses = [];
    const parts = responseBody.split(/--batch/);
    parts.forEach((part) => {
      if (part.includes("HTTP/1.1")) {
        const statusMatch = part.match(/HTTP\/1\.1 (\d{3})/);
        const bodyMatch = part.match(/\r\n\r\n({.*})/s);
        responses.push({
          status: statusMatch ? parseInt(statusMatch[1]) : 500,
          body: bodyMatch ? JSON.parse(bodyMatch[1]) : null
        });
      }
    });
    return responses;
  }
  /**
   * Test connection
   */
  async testConnection() {
    var _a;
    try {
      await this.get("/", { $top: 1 });
      return { success: true, message: "Connection successful" };
    } catch (error) {
      return {
        success: false,
        message: error.message || "Connection failed",
        details: (_a = error.response) == null ? void 0 : _a.data
      };
    }
  }
};

// src/utils/field-mapper.ts
var import_lodash = require("lodash");
var FieldMapper = class {
  mappings;
  lookupCache = /* @__PURE__ */ new Map();
  constructor(mappings) {
    this.mappings = mappings.filter((m) => m.enabled);
  }
  /**
   * Map SAP data to CRM format
   */
  mapToCRM(sapData) {
    const result = {};
    for (const mapping of this.mappings) {
      try {
        const sapValue = (0, import_lodash.get)(sapData, mapping.sapField);
        if (sapValue === void 0 || sapValue === null) {
          if (mapping.required && mapping.defaultValue !== void 0) {
            (0, import_lodash.set)(result, mapping.crmField, mapping.defaultValue);
          }
          continue;
        }
        const transformedValue = this.applyTransformation(
          sapValue,
          mapping.transformation,
          "TO_CRM"
        );
        (0, import_lodash.set)(result, mapping.crmField, transformedValue);
      } catch (error) {
        console.error(`Field mapping error for ${mapping.sapField}:`, error);
        if (mapping.required && mapping.defaultValue !== void 0) {
          (0, import_lodash.set)(result, mapping.crmField, mapping.defaultValue);
        }
      }
    }
    return result;
  }
  /**
   * Map CRM data to SAP format
   */
  mapToSAP(crmData) {
    const result = {};
    for (const mapping of this.mappings) {
      try {
        const crmValue = (0, import_lodash.get)(crmData, mapping.crmField);
        if (crmValue === void 0 || crmValue === null) {
          if (mapping.required && mapping.defaultValue !== void 0) {
            (0, import_lodash.set)(result, mapping.sapField, mapping.defaultValue);
          }
          continue;
        }
        const transformedValue = this.applyTransformation(
          crmValue,
          mapping.transformation,
          "TO_SAP"
        );
        (0, import_lodash.set)(result, mapping.sapField, transformedValue);
      } catch (error) {
        console.error(`Field mapping error for ${mapping.crmField}:`, error);
      }
    }
    return result;
  }
  applyTransformation(value, transformation, direction) {
    if (!transformation) return value;
    switch (transformation.type) {
      case "DIRECT":
        return value;
      case "LOOKUP":
        return this.applyLookup(value, transformation, direction);
      case "FORMULA":
        return this.applyFormula(value, transformation.formula);
      case "CUSTOM":
        return this.applyCustomTransformation(value, transformation.customFunction);
      default:
        return value;
    }
  }
  applyLookup(value, transformation, direction) {
    if (transformation.valueMappings && transformation.valueMappings.length > 0) {
      if (direction === "TO_CRM") {
        const mapping = transformation.valueMappings.find((m) => m.sapValue === String(value));
        return (mapping == null ? void 0 : mapping.crmValue) ?? value;
      } else {
        const mapping = transformation.valueMappings.find((m) => m.crmValue === String(value));
        return (mapping == null ? void 0 : mapping.sapValue) ?? value;
      }
    }
    if (transformation.lookupTable) {
      const cacheKey = `${transformation.lookupTable}:${transformation.lookupKeyField}`;
      const cache = this.lookupCache.get(cacheKey);
      if (cache) {
        return cache.get(String(value)) ?? value;
      }
    }
    return value;
  }
  applyFormula(value, formula) {
    if (!formula) return value;
    try {
      const formulaUpper = formula.toUpperCase();
      if (formulaUpper.startsWith("UPPER")) {
        return String(value).toUpperCase();
      }
      if (formulaUpper.startsWith("LOWER")) {
        return String(value).toLowerCase();
      }
      if (formulaUpper.startsWith("TRIM")) {
        return String(value).trim();
      }
      if (formulaUpper.startsWith("SUBSTRING")) {
        const match = formula.match(/SUBSTRING\((\d+),(\d+)\)/i);
        if (match) {
          return String(value).substring(parseInt(match[1]), parseInt(match[2]));
        }
      }
      if (formulaUpper.startsWith("DATE_FORMAT")) {
        const date = new Date(value);
        return date.toISOString().split("T")[0];
      }
      if (formulaUpper.startsWith("NUMBER")) {
        return parseFloat(value) || 0;
      }
      if (formulaUpper.startsWith("BOOLEAN")) {
        return value === "X" || value === "1" || value === "true" || value === true;
      }
      return value;
    } catch (error) {
      console.error("Formula evaluation error:", error);
      return value;
    }
  }
  applyCustomTransformation(value, customFunction) {
    if (!customFunction) return value;
    const registeredFunctions = {
      "formatPhone": (v) => String(v).replace(/\D/g, ""),
      "formatEmail": (v) => String(v).toLowerCase().trim(),
      "parseAmount": (v) => parseFloat(String(v).replace(/[^0-9.-]/g, "")),
      "booleanToX": (v) => v ? "X" : "",
      "xToBoolean": (v) => v === "X" || v === "x"
    };
    const fn = registeredFunctions[customFunction];
    return fn ? fn(value) : value;
  }
  /**
   * Load lookup data into cache
   */
  loadLookupData(tableName, keyField, data) {
    const cacheKey = `${tableName}:${keyField}`;
    const cache = /* @__PURE__ */ new Map();
    data.forEach((item) => {
      const key = String((0, import_lodash.get)(item, keyField));
      cache.set(key, item);
    });
    this.lookupCache.set(cacheKey, cache);
  }
  /**
   * Validate data against mapping rules
   */
  validate(data, direction) {
    const errors = [];
    const warnings = [];
    for (const mapping of this.mappings) {
      const fieldName = direction === "SAP" ? mapping.sapField : mapping.crmField;
      const value = (0, import_lodash.get)(data, fieldName);
      if (mapping.required && (value === void 0 || value === null || value === "")) {
        errors.push({
          field: fieldName,
          rule: "REQUIRED",
          message: `Field ${fieldName} is required`
        });
        continue;
      }
      if (mapping.validationRules) {
        for (const rule of mapping.validationRules) {
          const isValid = this.checkValidationRule(value, rule);
          if (!isValid) {
            errors.push({
              field: fieldName,
              rule: rule.type,
              message: rule.message,
              value
            });
          }
        }
      }
    }
    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }
  checkValidationRule(value, rule) {
    if (value === void 0 || value === null) return true;
    switch (rule.type) {
      case "REGEX":
        return new RegExp(rule.value).test(String(value));
      case "RANGE":
        const num = parseFloat(value);
        return num >= rule.value.min && num <= rule.value.max;
      case "ENUM":
        return rule.value.includes(value);
      case "CUSTOM":
        return true;
      default:
        return true;
    }
  }
};

// src/services/employee-sync.ts
var import_lodash2 = require("lodash");
var import_uuid = require("uuid");
var EmployeeSyncService = class {
  odataClient;
  config;
  logger;
  fieldMapper;
  constructor(config, odataClient, logger) {
    this.config = config;
    this.odataClient = odataClient;
    this.logger = logger;
    this.fieldMapper = new FieldMapper(
      config.fieldMappings.filter((m) => m.entityType === "EMPLOYEE")
    );
  }
  /**
   * Full sync of employees from SAP to CRM
   */
  async syncFromSAP(tenantId, options) {
    const syncId = (0, import_uuid.v4)();
    const startTime = /* @__PURE__ */ new Date();
    const errors = [];
    this.logger.info(`Starting employee sync [${syncId}]`, {
      tenantId,
      deltaSync: options == null ? void 0 : options.deltaSync,
      lastSyncDate: options == null ? void 0 : options.lastSyncDate
    });
    try {
      const queryOptions = this.buildQueryOptions(options);
      this.logger.info("Fetching employees from SAP...");
      const sapEmployees = await this.odataClient.getAll(
        "EmployeeSet",
        queryOptions
      );
      this.logger.info(`Fetched ${sapEmployees.length} employees from SAP`);
      const existingEmployees = await this.fetchCRMEmployees(tenantId);
      const existingMap = new Map(
        existingEmployees.map((e) => [e.sapPernr, e])
      );
      const batches = (0, import_lodash2.chunk)(sapEmployees, this.config.syncSettings.batchSize);
      let processed = 0;
      let created = 0;
      let updated = 0;
      let failed = 0;
      let skipped = 0;
      for (const batch of batches) {
        const batchResults = await Promise.allSettled(
          batch.map(async (sapEmp) => {
            var _a;
            try {
              const existingEmp = existingMap.get(sapEmp.Pernr);
              if (existingEmp) {
                const shouldUpdate = await this.checkForUpdate(
                  sapEmp,
                  existingEmp,
                  this.config.syncSettings.conflictResolution
                );
                if (shouldUpdate) {
                  await this.updateCRMEmployee(sapEmp, existingEmp, tenantId);
                  updated++;
                } else {
                  skipped++;
                }
              } else {
                await this.createCRMEmployee(sapEmp, tenantId);
                created++;
              }
              processed++;
            } catch (error) {
              failed++;
              errors.push({
                id: (0, import_uuid.v4)(),
                timestamp: /* @__PURE__ */ new Date(),
                entityType: "EMPLOYEE",
                recordId: sapEmp.Pernr,
                sapId: sapEmp.Pernr,
                errorCode: error.code || "SYNC_ERROR",
                errorMessage: error.message,
                errorDetails: (_a = error.response) == null ? void 0 : _a.data,
                retryCount: 0,
                resolved: false
              });
              if (!this.config.errorHandling.skipOnError) {
                throw error;
              }
            }
          })
        );
        this.logger.info(`Processed batch: ${processed}/${sapEmployees.length}`);
      }
      if (!(options == null ? void 0 : options.deltaSync)) {
        const deletedEmployees = (0, import_lodash2.differenceBy)(
          existingEmployees,
          sapEmployees,
          (emp) => "sapPernr" in emp ? emp.sapPernr : emp.Pernr
        );
        for (const emp of deletedEmployees) {
          if ("id" in emp) {
            await this.markEmployeeInactive(emp.id);
            updated++;
          }
        }
      }
      const endTime = /* @__PURE__ */ new Date();
      return {
        id: syncId,
        connectionId: this.config.id,
        startTime,
        endTime,
        status: errors.length === 0 ? "SUCCESS" : "PARTIAL",
        totalRecords: sapEmployees.length,
        processedRecords: processed,
        successRecords: created + updated,
        failedRecords: failed,
        skippedRecords: skipped,
        direction: "SAP_TO_CRM",
        entityTypes: ["EMPLOYEE"],
        errors,
        lastDeltaValue: sapEmployees.length > 0 ? sapEmployees[sapEmployees.length - 1].Aession : void 0
      };
    } catch (error) {
      this.logger.error("Employee sync failed", error);
      return {
        id: syncId,
        connectionId: this.config.id,
        startTime,
        endTime: /* @__PURE__ */ new Date(),
        status: "FAILED",
        totalRecords: 0,
        processedRecords: 0,
        successRecords: 0,
        failedRecords: 1,
        skippedRecords: 0,
        direction: "SAP_TO_CRM",
        entityTypes: ["EMPLOYEE"],
        errors: [{
          id: (0, import_uuid.v4)(),
          timestamp: /* @__PURE__ */ new Date(),
          entityType: "EMPLOYEE",
          errorCode: error.code || "SYNC_FAILED",
          errorMessage: error.message,
          errorDetails: error.stack,
          retryCount: 0,
          resolved: false
        }]
      };
    }
  }
  /**
   * Sync single employee from SAP
   */
  async syncSingleEmployee(sapPernr, tenantId) {
    this.logger.info(`Syncing single employee: ${sapPernr}`);
    const sapEmployee = await this.odataClient.getById(
      "EmployeeSet",
      sapPernr
    );
    const existingEmployee = await this.findCRMEmployeeBySapPernr(sapPernr, tenantId);
    if (existingEmployee) {
      return this.updateCRMEmployee(sapEmployee, existingEmployee, tenantId);
    } else {
      return this.createCRMEmployee(sapEmployee, tenantId);
    }
  }
  /**
   * Sync employees from CRM to SAP
   */
  async syncToSAP(tenantId, employeeIds) {
    const syncId = (0, import_uuid.v4)();
    const startTime = /* @__PURE__ */ new Date();
    const errors = [];
    this.logger.info(`Starting CRM to SAP sync [${syncId}]`);
    try {
      const employees = employeeIds ? await this.fetchCRMEmployeesByIds(employeeIds, tenantId) : await this.fetchModifiedCRMEmployees(tenantId);
      let processed = 0;
      let success = 0;
      let failed = 0;
      for (const employee of employees) {
        try {
          const sapData = this.mapToSAPEmployee(employee);
          if (employee.sapPernr) {
            await this.odataClient.update("EmployeeSet", employee.sapPernr, sapData);
          } else {
            const result = await this.odataClient.create("EmployeeSet", sapData);
            await this.updateCRMEmployeeSapId(employee.id, result.Pernr);
          }
          success++;
          processed++;
        } catch (error) {
          failed++;
          errors.push({
            id: (0, import_uuid.v4)(),
            timestamp: /* @__PURE__ */ new Date(),
            entityType: "EMPLOYEE",
            crmId: employee.id,
            sapId: employee.sapPernr,
            errorCode: error.code || "SAP_SYNC_ERROR",
            errorMessage: error.message,
            retryCount: 0,
            resolved: false
          });
        }
      }
      return {
        id: syncId,
        connectionId: this.config.id,
        startTime,
        endTime: /* @__PURE__ */ new Date(),
        status: errors.length === 0 ? "SUCCESS" : "PARTIAL",
        totalRecords: employees.length,
        processedRecords: processed,
        successRecords: success,
        failedRecords: failed,
        skippedRecords: 0,
        direction: "CRM_TO_SAP",
        entityTypes: ["EMPLOYEE"],
        errors
      };
    } catch (error) {
      this.logger.error("CRM to SAP sync failed", error);
      throw error;
    }
  }
  buildQueryOptions(options) {
    const queryOptions = {
      $select: "Pernr,Ename,Vorna,Nachn,Gesch,Gbdat,Email,Celph,Bukrs,Werks,Btrtl,Persg,Persk,Orgeh,Plans,Stell,Kostl,Begda,Endda,Stat2",
      $orderby: "Pernr"
    };
    const filters = [];
    if ((options == null ? void 0 : options.deltaSync) && options.lastSyncDate) {
      const dateStr = options.lastSyncDate.toISOString().split("T")[0].replace(/-/g, "");
      filters.push(`Aession ge '${dateStr}'`);
    }
    if (options == null ? void 0 : options.filters) {
      Object.entries(options.filters).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          filters.push(`(${value.map((v) => `${key} eq '${v}'`).join(" or ")})`);
        } else {
          filters.push(`${key} eq '${value}'`);
        }
      });
    }
    if (this.config.syncSettings.filters) {
      this.config.syncSettings.filters.forEach((filter) => {
        switch (filter.operator) {
          case "eq":
            filters.push(`${filter.field} eq '${filter.value}'`);
            break;
          case "ne":
            filters.push(`${filter.field} ne '${filter.value}'`);
            break;
          case "in":
            if (Array.isArray(filter.value)) {
              filters.push(`(${filter.value.map((v) => `${filter.field} eq '${v}'`).join(" or ")})`);
            }
            break;
        }
      });
    }
    if (filters.length > 0) {
      queryOptions.$filter = filters.join(" and ");
    }
    return queryOptions;
  }
  async checkForUpdate(sapEmployee, crmEmployee, strategy) {
    switch (strategy) {
      case "SAP_WINS":
        return true;
      case "CRM_WINS":
        return false;
      case "LATEST_WINS":
        const sapModDate = sapEmployee.Aession ? new Date(sapEmployee.Aession) : /* @__PURE__ */ new Date(0);
        const crmModDate = crmEmployee.lastSyncedAt || /* @__PURE__ */ new Date(0);
        return sapModDate > crmModDate;
      case "MANUAL_REVIEW":
        await this.queueForReview(sapEmployee, crmEmployee);
        return false;
      case "MERGE":
        return true;
      default:
        return true;
    }
  }
  async createCRMEmployee(sapEmployee, tenantId) {
    const crmEmployee = this.mapToCRMEmployee(sapEmployee, tenantId);
    this.logger.info(`Creating CRM employee: ${crmEmployee.employeeId}`);
    return crmEmployee;
  }
  async updateCRMEmployee(sapEmployee, existingEmployee, tenantId) {
    const updates = this.mapToCRMEmployee(sapEmployee, tenantId);
    const updatedEmployee = {
      ...existingEmployee,
      ...updates,
      id: existingEmployee.id,
      lastSyncedAt: /* @__PURE__ */ new Date()
    };
    this.logger.info(`Updating CRM employee: ${updatedEmployee.employeeId}`);
    return updatedEmployee;
  }
  mapToCRMEmployee(sapEmployee, tenantId) {
    return {
      id: (0, import_uuid.v4)(),
      employeeId: sapEmployee.Pernr,
      firstName: sapEmployee.Vorna,
      lastName: sapEmployee.Nachn,
      email: sapEmployee.Email,
      phone: sapEmployee.Celph,
      dateOfBirth: this.parseSAPDate(sapEmployee.Gbdat),
      gender: this.mapGender(sapEmployee.Gesch),
      hireDate: this.parseSAPDate(sapEmployee.Begda),
      terminationDate: sapEmployee.Endda !== "99991231" ? this.parseSAPDate(sapEmployee.Endda) : void 0,
      status: this.mapStatus(sapEmployee.Stat2),
      departmentId: "",
      // Would be resolved via lookup
      designationId: "",
      // Would be resolved via lookup
      costCenterId: sapEmployee.Kostl,
      sapPernr: sapEmployee.Pernr,
      sapOrgUnit: sapEmployee.Orgeh,
      sapPosition: sapEmployee.Plans,
      lastSyncedAt: /* @__PURE__ */ new Date(),
      tenantId
    };
  }
  mapToSAPEmployee(crmEmployee) {
    return {
      Vorna: crmEmployee.firstName,
      Nachn: crmEmployee.lastName,
      Email: crmEmployee.email,
      Celph: crmEmployee.phone,
      Gbdat: this.formatSAPDate(crmEmployee.dateOfBirth),
      Gesch: this.reverseMapGender(crmEmployee.gender),
      Begda: this.formatSAPDate(crmEmployee.hireDate),
      Endda: crmEmployee.terminationDate ? this.formatSAPDate(crmEmployee.terminationDate) : "99991231"
    };
  }
  parseSAPDate(dateStr) {
    const year = parseInt(dateStr.substring(0, 4));
    const month = parseInt(dateStr.substring(4, 6)) - 1;
    const day = parseInt(dateStr.substring(6, 8));
    return new Date(year, month, day);
  }
  formatSAPDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}${month}${day}`;
  }
  mapGender(sapGender) {
    switch (sapGender) {
      case "1":
      case "M":
        return "MALE";
      case "2":
      case "F":
        return "FEMALE";
      default:
        return "OTHER";
    }
  }
  reverseMapGender(gender) {
    switch (gender) {
      case "MALE":
        return "1";
      case "FEMALE":
        return "2";
      default:
        return "0";
    }
  }
  mapStatus(sapStatus) {
    switch (sapStatus) {
      case "0":
        return "TERMINATED";
      case "1":
      case "2":
        return "INACTIVE";
      case "3":
        return "ACTIVE";
      default:
        return "ACTIVE";
    }
  }
  // Placeholder methods - would interact with actual CRM API/database
  async fetchCRMEmployees(tenantId) {
    return [];
  }
  async fetchCRMEmployeesByIds(ids, tenantId) {
    return [];
  }
  async fetchModifiedCRMEmployees(tenantId) {
    return [];
  }
  async findCRMEmployeeBySapPernr(pernr, tenantId) {
    return null;
  }
  async markEmployeeInactive(employeeId) {
  }
  async updateCRMEmployeeSapId(employeeId, sapPernr) {
  }
  async queueForReview(sapEmployee, crmEmployee) {
  }
};

// src/utils/logger.ts
var Logger = class {
  name;
  level;
  handlers;
  constructor(name, level = "info") {
    this.name = name;
    this.level = level;
    this.handlers = [new ConsoleLogHandler()];
  }
  addHandler(handler) {
    this.handlers.push(handler);
  }
  debug(message, context) {
    this.log("debug", message, context);
  }
  info(message, context) {
    this.log("info", message, context);
  }
  warn(message, context) {
    this.log("warn", message, context);
  }
  error(message, error, context) {
    this.log("error", message, context, error instanceof Error ? error : new Error(String(error)));
  }
  log(level, message, context, error) {
    if (!this.shouldLog(level)) return;
    const entry = {
      timestamp: /* @__PURE__ */ new Date(),
      level,
      message: `[${this.name}] ${message}`,
      context,
      error
    };
    this.handlers.forEach((handler) => handler.handle(entry));
  }
  shouldLog(level) {
    const levels = ["debug", "info", "warn", "error"];
    return levels.indexOf(level) >= levels.indexOf(this.level);
  }
};
var ConsoleLogHandler = class {
  handle(entry) {
    const timestamp = entry.timestamp.toISOString();
    const prefix = `${timestamp} [${entry.level.toUpperCase()}]`;
    switch (entry.level) {
      case "debug":
        console.debug(prefix, entry.message, entry.context || "");
        break;
      case "info":
        console.info(prefix, entry.message, entry.context || "");
        break;
      case "warn":
        console.warn(prefix, entry.message, entry.context || "");
        break;
      case "error":
        console.error(prefix, entry.message, entry.context || "", entry.error || "");
        break;
    }
  }
};
var DatabaseLogHandler = class {
  tableName;
  constructor(tableName = "integration_logs") {
    this.tableName = tableName;
  }
  async handle(entry) {
    var _a, _b;
    const logRecord = {
      timestamp: entry.timestamp,
      level: entry.level,
      message: entry.message,
      context: JSON.stringify(entry.context),
      error_message: (_a = entry.error) == null ? void 0 : _a.message,
      error_stack: (_b = entry.error) == null ? void 0 : _b.stack
    };
  }
};

// src/index.ts
var SAPConnector = class {
  config;
  odataClient;
  logger;
  employeeSyncService;
  constructor(config) {
    var _a;
    this.config = {
      ...config,
      syncSettings: { ...DEFAULT_SYNC_SETTINGS, ...config.syncSettings },
      errorHandling: { ...DEFAULT_ERROR_HANDLING, ...config.errorHandling }
    };
    this.logger = new Logger(
      `SAP-${config.name}`,
      ((_a = config.errorHandling.logLevel) == null ? void 0 : _a.toLowerCase()) || "info"
    );
    this.odataClient = new SAPODataClient(this.config, this.logger);
    this.employeeSyncService = new EmployeeSyncService(
      this.config,
      this.odataClient,
      this.logger
    );
  }
  /**
   * Test the connection to SAP
   */
  async testConnection() {
    this.logger.info("Testing SAP connection...");
    return this.odataClient.testConnection();
  }
  /**
   * Sync employees from SAP to CRM
   */
  async syncEmployeesFromSAP(tenantId, options) {
    return this.employeeSyncService.syncFromSAP(tenantId, options);
  }
  /**
   * Sync employees from CRM to SAP
   */
  async syncEmployeesToSAP(tenantId, employeeIds) {
    return this.employeeSyncService.syncToSAP(tenantId, employeeIds);
  }
  /**
   * Sync a single employee
   */
  async syncSingleEmployee(sapPernr, tenantId) {
    return this.employeeSyncService.syncSingleEmployee(sapPernr, tenantId);
  }
  /**
   * Get OData client for custom queries
   */
  getODataClient() {
    return this.odataClient;
  }
  /**
   * Get current configuration
   */
  getConfig() {
    return this.config;
  }
};
function createSAPConnector(options) {
  const config = {
    id: options.id,
    name: options.name,
    type: "ODATA",
    enabled: true,
    authentication: {
      type: "BASIC",
      username: options.username,
      password: options.password
    },
    systemId: options.systemId,
    client: options.client,
    language: "EN",
    baseUrl: options.baseUrl,
    syncSettings: DEFAULT_SYNC_SETTINGS,
    fieldMappings: [],
    errorHandling: DEFAULT_ERROR_HANDLING,
    createdAt: /* @__PURE__ */ new Date(),
    updatedAt: /* @__PURE__ */ new Date()
  };
  return new SAPConnector(config);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ConsoleLogHandler,
  DEFAULT_ERROR_HANDLING,
  DEFAULT_SYNC_SETTINGS,
  DatabaseLogHandler,
  EmployeeSyncService,
  FieldMapper,
  Logger,
  SAPConnector,
  SAPODataClient,
  createSAPConnector
});
