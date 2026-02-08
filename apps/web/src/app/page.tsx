import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ArrowRight, BarChart3, Users, Shield, Zap } from 'lucide-react';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center space-x-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
              CX
            </div>
            <span className="text-xl font-bold">Super CRM</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6">
            <Link href="#features" className="text-sm font-medium hover:text-primary">
              Features
            </Link>
            <Link href="#modules" className="text-sm font-medium hover:text-primary">
              Modules
            </Link>
            <Link href="#pricing" className="text-sm font-medium hover:text-primary">
              Pricing
            </Link>
          </nav>
          <div className="flex items-center gap-4">
            <Link href="/login">
              <Button variant="ghost">Sign In</Button>
            </Link>
            <Link href="/register">
              <Button>Get Started</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="container flex flex-col items-center justify-center gap-4 py-24 md:py-32 text-center">
        <div className="inline-flex items-center rounded-full border px-3 py-1 text-sm">
          🎉 <span className="ml-2">Enterprise-Ready HR & Company Management</span>
        </div>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl lg:text-7xl max-w-4xl">
          Run Your Entire Company with{' '}
          <span className="gradient-text">One Platform</span>
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground md:text-xl">
          Super CRM is a production-grade, enterprise solution for HR management, payroll,
          employee lifecycle, operations, analytics, and seamless integrations.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 mt-4">
          <Link href="/register">
            <Button size="xl" className="gap-2">
              Start Free Trial <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="#demo">
            <Button size="xl" variant="outline">
              Watch Demo
            </Button>
          </Link>
        </div>
        <p className="text-sm text-muted-foreground mt-4">
          No credit card required • 14-day free trial • Cancel anytime
        </p>
      </section>

      {/* Features Grid */}
      <section id="features" className="container py-24 bg-muted/50">
        <div className="text-center mb-16">
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
            Everything You Need to Manage Your Company
          </h2>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            From hiring to retiring, Super CRM handles every aspect of your workforce management.
          </p>
        </div>
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Users,
              title: 'HR Management',
              description: 'Complete employee lifecycle from onboarding to offboarding',
            },
            {
              icon: BarChart3,
              title: 'Analytics & AI',
              description: 'AI-powered insights and natural language queries',
            },
            {
              icon: Shield,
              title: 'Compliance & Security',
              description: 'Enterprise-grade security with full audit trails',
            },
            {
              icon: Zap,
              title: 'Integrations',
              description: 'Connect with SAP, ERP systems, and more',
            },
          ].map((feature, index) => (
            <div key={index} className="stat-card text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <feature.icon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{feature.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Modules Section */}
      <section id="modules" className="container py-24">
        <div className="text-center mb-16">
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
            Comprehensive Modules
          </h2>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            Every module is built for scale and designed for enterprise needs.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            '👥 Employee Directory',
            '🏢 Department Management',
            '⏰ Attendance Tracking',
            '📅 Leave Management',
            '💰 Payroll & Payslips',
            '📈 Performance Reviews',
            '📄 Document Management',
            '📦 Asset Tracking',
            '🔗 SAP Integration',
            '📊 Excel/CSV Import',
            '🤖 AI Analytics',
            '📢 Announcements',
            '✅ Workflow Approvals',
            '🔐 Audit Logs',
            '⚙️ Multi-tenant Support',
          ].map((module, index) => (
            <div
              key={index}
              className="flex items-center gap-3 rounded-lg border p-4 hover:bg-muted/50 transition-colors"
            >
              <span className="text-2xl">{module.split(' ')[0]}</span>
              <span className="font-medium">{module.slice(module.indexOf(' ') + 1)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* CTA Section */}
      <section className="border-t bg-muted/50">
        <div className="container py-24 text-center">
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
            Ready to Transform Your Company Management?
          </h2>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            Join thousands of companies using Super CRM to streamline their operations.
          </p>
          <div className="mt-8">
            <Link href="/register">
              <Button size="xl" className="gap-2">
                Get Started for Free <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-12">
        <div className="container">
          <div className="grid gap-8 md:grid-cols-4">
            <div>
              <Link href="/" className="flex items-center space-x-2 mb-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
                  CX
                </div>
                <span className="text-xl font-bold">Super CRM</span>
              </Link>
              <p className="text-sm text-muted-foreground">
                Enterprise company management platform for the modern workforce.
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Product</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li><Link href="#features" className="hover:text-foreground">Features</Link></li>
                <li><Link href="#modules" className="hover:text-foreground">Modules</Link></li>
                <li><Link href="#pricing" className="hover:text-foreground">Pricing</Link></li>
                <li><Link href="/docs" className="hover:text-foreground">Documentation</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Company</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li><Link href="/about" className="hover:text-foreground">About</Link></li>
                <li><Link href="/blog" className="hover:text-foreground">Blog</Link></li>
                <li><Link href="/careers" className="hover:text-foreground">Careers</Link></li>
                <li><Link href="/contact" className="hover:text-foreground">Contact</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Legal</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li><Link href="/privacy" className="hover:text-foreground">Privacy Policy</Link></li>
                <li><Link href="/terms" className="hover:text-foreground">Terms of Service</Link></li>
                <li><Link href="/security" className="hover:text-foreground">Security</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-12 border-t pt-8 text-center text-sm text-muted-foreground">
            <p>© {new Date().getFullYear()} Super CRM. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
