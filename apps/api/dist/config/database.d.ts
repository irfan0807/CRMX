import { PrismaClient } from '@prisma/client';
export declare const prisma: PrismaClient<import("@prisma/client").Prisma.PrismaClientOptions, never, import("@prisma/client/runtime/library").DefaultArgs>;
export declare function paginate<T>(model: any, args: {
    where?: any;
    orderBy?: any;
    include?: any;
    select?: any;
}, page?: number, limit?: number): Promise<{
    data: T[];
    meta: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
    };
}>;
export default prisma;
//# sourceMappingURL=database.d.ts.map