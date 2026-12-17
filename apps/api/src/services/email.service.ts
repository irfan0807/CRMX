import nodemailer from 'nodemailer';
import { config } from '../config';
import { logger } from '../utils/logger';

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

class EmailService {
  private transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.password,
      },
    });
  }

  /** True when real mail settings are present. Without them nothing is sent. */
  get isConfigured(): boolean {
    return !!process.env.SMTP_HOST && config.smtp.host !== 'smtp.example.com';
  }

  async sendEmail(options: EmailOptions): Promise<void> {
    if (!this.isConfigured) {
      logger.warn('Email not sent: SMTP_HOST is not set', { subject: options.subject });
      return;
    }
    try {
      await this.transporter.sendMail({
        from: config.smtp.from,
        to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        attachments: options.attachments,
      });

      logger.info('Email sent successfully', { to: options.to, subject: options.subject });
    } catch (error) {
      logger.error('Failed to send email', { error, to: options.to, subject: options.subject });
      throw error;
    }
  }

  async sendWelcomeEmail(to: string, name: string, tempPassword: string): Promise<void> {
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
              <a href="${config.appUrl}/login" class="button">Login Now</a>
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

  async sendPasswordResetEmail(to: string, name: string, resetToken: string): Promise<void> {
    const resetUrl = `${config.appUrl}/reset-password?token=${resetToken}`;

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

  async sendLeaveRequestEmail(
    to: string,
    managerName: string,
    employeeName: string,
    leaveType: string,
    startDate: string,
    endDate: string,
    reason?: string,
  ): Promise<void> {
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
              <a href="${config.appUrl}/leaves" class="button">View Request</a>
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

  async sendPayslipEmail(
    to: string,
    employeeName: string,
    period: string,
    netPay: string,
    pdfAttachment?: Buffer,
  ): Promise<void> {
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
              <a href="${config.appUrl}/payroll/my-payslips" class="button">View Payslip</a>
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

  async sendNotificationEmail(
    to: string,
    name: string,
    title: string,
    message: string,
    actionUrl?: string,
  ): Promise<void> {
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

export const emailService = new EmailService();
export default emailService;
