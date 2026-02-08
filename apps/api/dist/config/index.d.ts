export declare const config: {
    port: number;
    nodeEnv: string;
    corsOrigins: string[];
    databaseUrl: string;
    redis: {
        host: string;
        port: number;
        password: string;
        url: string | undefined;
    };
    jwt: {
        secret: string;
        expiresIn: string;
        refreshExpiresIn: string;
    };
    s3: {
        endpoint: string;
        accessKey: string;
        secretKey: string;
        bucket: string;
        region: string;
    };
    email: {
        host: string;
        port: number;
        user: string | undefined;
        password: string | undefined;
        from: string;
    };
    ai: {
        serviceUrl: string;
        openaiApiKey: string | undefined;
    };
    sap: {
        baseUrl: string | undefined;
        clientId: string | undefined;
        clientSecret: string | undefined;
        username: string | undefined;
        password: string | undefined;
    };
    security: {
        bcryptRounds: number;
        encryptionKey: string;
    };
    rabbitmq: {
        url: string;
    };
    elasticsearch: {
        url: string;
    };
};
//# sourceMappingURL=index.d.ts.map