'use client';

import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  BarChart3,
  LineChart,
  PieChart,
  TrendingUp,
  Users,
  IndianRupee,
  Clock,
  Send,
  Sparkles,
  Download,
  RefreshCw,
} from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { analyticsApi } from '@/lib/api';
import { formatCurrency, formatNumber, formatPercentage } from '@/lib/utils';

export default function AnalyticsPage() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [aiQuery, setAiQuery] = useState('');
  const [aiResponse, setAiResponse] = useState<string | null>(null);

  // Fetch dashboard data
  const { data: dashboardData, isLoading } = useQuery({
    queryKey: ['analytics-dashboard'],
    queryFn: () => analyticsApi.getDashboard(),
  });

  // Fetch HR analytics
  const { data: hrData } = useQuery({
    queryKey: ['analytics-hr'],
    queryFn: () => analyticsApi.getHrAnalytics(),
  });

  // AI Query mutation
  const aiMutation = useMutation({
    mutationFn: (query: string) => analyticsApi.askAi(query),
    onSuccess: (data) => {
      setAiResponse(data.data?.response || 'No response generated.');
    },
  });

  const handleAiQuery = () => {
    if (aiQuery.trim()) {
      aiMutation.mutate(aiQuery);
    }
  };

  const sampleQueries = [
    'What is the average salary by department?',
    'Show me employee turnover trends',
    'Which department has the highest attendance rate?',
    'Predict next month payroll expenses',
    'List top performers this quarter',
  ];

  return (
    <div className="flex flex-col">
      <Header
        title="Analytics & Insights"
        subtitle="AI-powered business intelligence and reporting"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm">
              <Download className="h-4 w-4 mr-2" />
              Export Report
            </Button>
            <Button variant="outline" size="sm">
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="flex-1 space-y-6 p-6">
        {/* AI Query Section */}
        <Card className="border-primary/20 bg-gradient-to-r from-primary/5 to-purple-500/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              AI Analytics Assistant
            </CardTitle>
            <CardDescription>
              Ask questions about your data in natural language
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                placeholder="Ask anything about your company data..."
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleAiQuery()}
                className="flex-1"
              />
              <Button onClick={handleAiQuery} disabled={aiMutation.isPending}>
                {aiMutation.isPending ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>

            {/* Sample queries */}
            <div className="flex flex-wrap gap-2">
              {sampleQueries.map((query, index) => (
                <Button
                  key={index}
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => setAiQuery(query)}
                >
                  {query}
                </Button>
              ))}
            </div>

            {/* AI Response */}
            {aiResponse && (
              <div className="mt-4 p-4 rounded-lg bg-muted/50 border">
                <p className="text-sm font-medium mb-2">AI Response:</p>
                <p className="text-sm text-muted-foreground">{aiResponse}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Main Analytics Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="hr">HR Analytics</TabsTrigger>
            <TabsTrigger value="attendance">Attendance</TabsTrigger>
            <TabsTrigger value="payroll">Payroll</TabsTrigger>
            <TabsTrigger value="performance">Performance</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="mt-6 space-y-6">
            {/* Key Metrics */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Employees</CardTitle>
                  <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">156</div>
                  <div className="flex items-center gap-1 text-xs">
                    <TrendingUp className="h-3 w-3 text-green-500" />
                    <span className="text-green-500">+4.2%</span>
                    <span className="text-muted-foreground">vs last month</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg. Tenure</CardTitle>
                  <Clock className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">2.4 yrs</div>
                  <div className="text-xs text-muted-foreground">
                    Industry avg: 2.1 years
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg. Salary</CardTitle>
                  <IndianRupee className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{formatCurrency(3277)}</div>
                  <div className="flex items-center gap-1 text-xs">
                    <TrendingUp className="h-3 w-3 text-green-500" />
                    <span className="text-green-500">+5.2%</span>
                    <span className="text-muted-foreground">YoY</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Turnover Rate</CardTitle>
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">8.5%</div>
                  <div className="text-xs text-muted-foreground">
                    Industry avg: 12%
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Charts Grid */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Employee Growth Chart */}
              <Card>
                <CardHeader>
                  <CardTitle>Employee Growth</CardTitle>
                  <CardDescription>Headcount over the last 12 months</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-[300px] flex items-center justify-center bg-muted/20 rounded-lg">
                    <div className="text-center">
                      <LineChart className="h-12 w-12 mx-auto text-muted-foreground mb-2" />
                      <p className="text-sm text-muted-foreground">
                        Chart visualization would appear here
                      </p>
                      <p className="text-xs text-muted-foreground">
                        (Recharts integration)
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Department Distribution */}
              <Card>
                <CardHeader>
                  <CardTitle>Department Distribution</CardTitle>
                  <CardDescription>Employee count by department</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {[
                      { name: 'Engineering', count: 45, percentage: 29, color: 'bg-blue-500' },
                      { name: 'Sales', count: 35, percentage: 22, color: 'bg-green-500' },
                      { name: 'Marketing', count: 28, percentage: 18, color: 'bg-purple-500' },
                      { name: 'Finance', count: 18, percentage: 12, color: 'bg-yellow-500' },
                      { name: 'HR', count: 12, percentage: 8, color: 'bg-pink-500' },
                      { name: 'Others', count: 18, percentage: 11, color: 'bg-gray-500' },
                    ].map((dept) => (
                      <div key={dept.name} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2">
                            <span className={`h-3 w-3 rounded-full ${dept.color}`} />
                            {dept.name}
                          </span>
                          <span className="text-muted-foreground">
                            {dept.count} ({formatPercentage(dept.percentage, 0)})
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full ${dept.color} rounded-full`}
                            style={{ width: `${dept.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Additional Insights */}
            <div className="grid gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle>Age Distribution</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {[
                      { range: '18-25', count: 25 },
                      { range: '26-35', count: 68 },
                      { range: '36-45', count: 42 },
                      { range: '46-55', count: 15 },
                      { range: '55+', count: 6 },
                    ].map((age) => (
                      <div key={age.range} className="flex items-center justify-between">
                        <span className="text-sm">{age.range}</span>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${(age.count / 68) * 100}%` }}
                            />
                          </div>
                          <span className="text-sm text-muted-foreground w-8">{age.count}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Gender Ratio</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-center gap-8 py-4">
                    <div className="text-center">
                      <div className="text-3xl font-bold text-blue-500">58%</div>
                      <p className="text-sm text-muted-foreground">Male</p>
                    </div>
                    <div className="h-16 w-px bg-border" />
                    <div className="text-center">
                      <div className="text-3xl font-bold text-pink-500">42%</div>
                      <p className="text-sm text-muted-foreground">Female</p>
                    </div>
                  </div>
                  <div className="h-4 rounded-full overflow-hidden flex">
                    <div className="bg-blue-500" style={{ width: '58%' }} />
                    <div className="bg-pink-500" style={{ width: '42%' }} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Key Insights</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {[
                      { text: 'Engineering has highest retention', type: 'success' },
                      { text: '3 positions need to be filled', type: 'warning' },
                      { text: 'Avg leave utilization at 65%', type: 'info' },
                      { text: 'Performance reviews due next week', type: 'warning' },
                    ].map((insight, index) => (
                      <div
                        key={index}
                        className="flex items-center gap-2 p-2 rounded-lg bg-muted/50"
                      >
                        <Badge
                          variant={
                            insight.type === 'success'
                              ? 'success'
                              : insight.type === 'warning'
                              ? 'warning'
                              : 'info'
                          }
                          className="w-2 h-2 p-0 rounded-full"
                        />
                        <span className="text-sm">{insight.text}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="hr" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>HR Analytics</CardTitle>
                <CardDescription>Detailed HR metrics and trends</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] flex items-center justify-center bg-muted/20 rounded-lg">
                  <p className="text-muted-foreground">HR Analytics charts coming soon...</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="attendance" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Attendance Analytics</CardTitle>
                <CardDescription>Track attendance patterns and trends</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] flex items-center justify-center bg-muted/20 rounded-lg">
                  <p className="text-muted-foreground">Attendance Analytics coming soon...</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payroll" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Payroll Analytics</CardTitle>
                <CardDescription>Financial analysis and projections</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] flex items-center justify-center bg-muted/20 rounded-lg">
                  <p className="text-muted-foreground">Payroll Analytics coming soon...</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="performance" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Performance Analytics</CardTitle>
                <CardDescription>Employee performance metrics and ratings</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] flex items-center justify-center bg-muted/20 rounded-lg">
                  <p className="text-muted-foreground">Performance Analytics coming soon...</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
