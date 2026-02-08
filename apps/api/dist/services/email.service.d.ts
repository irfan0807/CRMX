interface EmailOptions {
    to: string | string[];
    subject: string;
    html: string;
    text?: string;
    attachments?: Array<{
        filename: string;
        content?: Buffer | string;
        path?: string;
    }>;
}
declare class EmailService {
    private transporter;
    constructor();
    sendEmail(options: EmailOptions): Promise<void>;
    sendWelcomeEmail(to: string, name: string, tempPassword: string): Promise<void>;
    sendPasswordResetEmail(to: string, name: string, resetToken: string): Promise<void>;
    sendLeaveRequestEmail(to: string, managerName: string, employeeName: string, leaveType: string, startDate: string, endDate: string, reason?: string): Promise<void>;
    sendPayslipEmail(to: string, employeeName: string, period: string, netPay: string, pdfAttachment?: Buffer): Promise<void>;
    sendNotificationEmail(to: string, name: string, title: string, message: string, actionUrl?: string): Promise<void>;
}
export declare const emailService: EmailService;
export default emailService;
//# sourceMappingURL=email.service.d.ts.map