"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.emailService = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
const config_1 = require("../config");
const logger_1 = require("../utils/logger");
class EmailService {
    transporter;
    constructor() {
        this.transporter = nodemailer_1.default.createTransport({
            host: config_1.config.smtp.host,
            port: config_1.config.smtp.port,
            secure: config_1.config.smtp.port === 465,
            auth: {
                user: config_1.config.smtp.user,
                pass: config_1.config.smtp.password,
            },
        });
    }
    async sendEmail(options) {
        try {
            await this.transporter.sendMail({
                from: config_1.config.smtp.from,
                to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
                subject: options.subject,
                html: options.html,
                text: options.text,
                attachments: options.attachments,
            });
            logger_1.logger.info('Email sent successfully', { to: options.to, subject: options.subject });
        }
        catch (error) {
            logger_1.logger.error('Failed to send email', { error, to: options.to, subject: options.subject });
            throw error;
        }
    }
    async sendWelcomeEmail(to, name, tempPassword) {
        const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #3B82F6; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; background: #f9f9f9; }
          .button { display: inline-block; padding: 12px 24px; background: #3B82F6; color: white; text-decoration: none; border-radius: 4px; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Welcome to CRMX</h1>
          </div>
          <div class="content">
            <p>Hello ${name},</p>
            <p>Your account has been created successfully. Here are your login credentials:</p>
            <p><strong>Temporary Password:</strong> ${tempPassword}</p>
            <p>Please login and change your password immediately.</p>
            <p style="text-align: center; margin: 30px 0;">
              <a href="${config_1.config.appUrl}/login" class="button">Login Now</a>
            </p>
          </div>
          <div class="footer">
            <p>© ${new Date().getFullYear()} CRMX. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;
        await this.sendEmail({
            to,
            subject: 'Welcome to CRMX - Your Account is Ready',
            html,
        });
    }
    async sendPasswordResetEmail(to, name, resetToken) {
        const resetUrl = `${config_1.config.appUrl}/reset-password?token=${resetToken}`;
        const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #3B82F6; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; background: #f9f9f9; }
          .button { display: inline-block; padding: 12px 24px; background: #3B82F6; color: white; text-decoration: none; border-radius: 4px; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Password Reset Request</h1>
          </div>
          <div class="content">
            <p>Hello ${name},</p>
            <p>We received a request to reset your password. Click the button below to create a new password:</p>
            <p style="text-align: center; margin: 30px 0;">
              <a href="${resetUrl}" class="button">Reset Password</a>
            </p>
            <p>This link will expire in 1 hour.</p>
            <p>If you didn't request this, please ignore this email or contact support.</p>
          </div>
          <div class="footer">
            <p>© ${new Date().getFullYear()} CRMX. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;
        await this.sendEmail({
            to,
            subject: 'Password Reset Request - CRMX',
            html,
        });
    }
    async sendLeaveRequestEmail(to, managerName, employeeName, leaveType, startDate, endDate, reason) {
        const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #3B82F6; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; background: #f9f9f9; }
          .details { background: white; padding: 15px; border-radius: 4px; margin: 15px 0; }
          .button { display: inline-block; padding: 12px 24px; background: #3B82F6; color: white; text-decoration: none; border-radius: 4px; margin: 5px; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Leave Request</h1>
          </div>
          <div class="content">
            <p>Hello ${managerName},</p>
            <p>${employeeName} has submitted a leave request for your approval.</p>
            <div class="details">
              <p><strong>Leave Type:</strong> ${leaveType}</p>
              <p><strong>From:</strong> ${startDate}</p>
              <p><strong>To:</strong> ${endDate}</p>
              ${reason ? `<p><strong>Reason:</strong> ${reason}</p>` : ''}
            </div>
            <p style="text-align: center; margin: 30px 0;">
              <a href="${config_1.config.appUrl}/leaves" class="button">View Request</a>
            </p>
          </div>
          <div class="footer">
            <p>© ${new Date().getFullYear()} CRMX. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;
        await this.sendEmail({
            to,
            subject: `Leave Request from ${employeeName} - Pending Approval`,
            html,
        });
    }
    async sendPayslipEmail(to, employeeName, period, netPay, pdfAttachment) {
        const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #3B82F6; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; background: #f9f9f9; }
          .highlight { background: white; padding: 15px; border-radius: 4px; text-align: center; margin: 15px 0; }
          .button { display: inline-block; padding: 12px 24px; background: #3B82F6; color: white; text-decoration: none; border-radius: 4px; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Payslip Available</h1>
          </div>
          <div class="content">
            <p>Hello ${employeeName},</p>
            <p>Your payslip for ${period} is now available.</p>
            <div class="highlight">
              <p><strong>Net Pay:</strong></p>
              <h2>${netPay}</h2>
            </div>
            <p style="text-align: center; margin: 30px 0;">
              <a href="${config_1.config.appUrl}/payroll/my-payslips" class="button">View Payslip</a>
            </p>
            <p>If you have any questions, please contact HR.</p>
          </div>
          <div class="footer">
            <p>© ${new Date().getFullYear()} CRMX. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;
        const attachments = pdfAttachment
            ? [{ filename: `payslip_${period}.pdf`, content: pdfAttachment }]
            : undefined;
        await this.sendEmail({
            to,
            subject: `Your Payslip for ${period} is Ready`,
            html,
            attachments,
        });
    }
    async sendNotificationEmail(to, name, title, message, actionUrl) {
        const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #3B82F6; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; background: #f9f9f9; }
          .button { display: inline-block; padding: 12px 24px; background: #3B82F6; color: white; text-decoration: none; border-radius: 4px; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>${title}</h1>
          </div>
          <div class="content">
            <p>Hello ${name},</p>
            <p>${message}</p>
            ${actionUrl ? `
            <p style="text-align: center; margin: 30px 0;">
              <a href="${actionUrl}" class="button">Take Action</a>
            </p>
            ` : ''}
          </div>
          <div class="footer">
            <p>© ${new Date().getFullYear()} CRMX. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;
        await this.sendEmail({
            to,
            subject: title,
            html,
        });
    }
}
exports.emailService = new EmailService();
exports.default = exports.emailService;
//# sourceMappingURL=email.service.js.map