'use client';

import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Brain,
  MessageSquare,
  TrendingUp,
  Users,
  AlertTriangle,
  Send,
  Sparkles,
  FileText,
  BarChart3,
  Lightbulb,
  RefreshCw,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

interface AIResponse {
  answer: string;
  insights?: string[];
  suggestions?: string[];
  confidence?: number;
}

interface AttritionPrediction {
  predictions: Array<{
    id: string;
    name: string;
    department: string;
    riskScore: number;
    factors: string[];
  }>;
  highRiskCount: number;
  factors: string[];
  recommendations: string[];
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export default function AIInsightsPage() {
  const [activeTab, setActiveTab] = useState('chat');
  const [question, setQuestion] = useState('');
  const [domain, setDomain] = useState('hr');
  const [messages, setMessages] = useState<Message[]>([]);
  const [reportType, setReportType] = useState('hr_summary');

  // Chat mutation
  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      const response = await api.post('/ai/chat', { message });
      return response.data;
    },
    onSuccess: (data) => {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: 'assistant',
          content: data.message,
          timestamp: new Date(),
        },
      ]);
    },
  });

  // Analysis mutation
  const analysisMutation = useMutation({
    mutationFn: async ({ question, domain }: { question: string; domain: string }) => {
      const response = await api.post(`/ai/analyze/${domain}`, { question });
      return response.data as AIResponse;
    },
  });

  // Attrition prediction
  const attritionQuery = useQuery({
    queryKey: ['ai-attrition'],
    queryFn: async () => {
      const response = await api.post('/ai/predict/attrition', {});
      return response.data as AttritionPrediction;
    },
    enabled: activeTab === 'predictions',
  });

  // Report generation mutation
  const reportMutation = useMutation({
    mutationFn: async (type: string) => {
      const response = await api.post('/ai/generate/report', { reportType: type, period: 'monthly' });
      return response.data;
    },
  });

  // Sentiment analysis
  const sentimentQuery = useQuery({
    queryKey: ['ai-sentiment'],
    queryFn: async () => {
      const response = await api.post('/ai/sentiment/analyze', {});
      return response.data;
    },
    enabled: activeTab === 'sentiment',
  });

  const handleSendMessage = () => {
    if (!question.trim()) return;

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        role: 'user',
        content: question,
        timestamp: new Date(),
      },
    ]);

    chatMutation.mutate(question);
    setQuestion('');
  };

  const handleAnalyze = () => {
    if (!question.trim()) return;
    analysisMutation.mutate({ question, domain });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Brain className="h-8 w-8 text-purple-500" />
            AI Insights & Analytics
          </h1>
          <p className="text-muted-foreground">
            AI-powered analysis, predictions, and intelligent assistance
          </p>
        </div>
        <Badge variant="outline" className="text-purple-600 border-purple-300">
          <Sparkles className="h-3 w-3 mr-1" />
          Powered by AI
        </Badge>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="chat" className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4" />
            AI Chat
          </TabsTrigger>
          <TabsTrigger value="analyze" className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Analyze
          </TabsTrigger>
          <TabsTrigger value="predictions" className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Predictions
          </TabsTrigger>
          <TabsTrigger value="reports" className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            Reports
          </TabsTrigger>
          <TabsTrigger value="sentiment" className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Sentiment
          </TabsTrigger>
        </TabsList>

        {/* AI Chat Tab */}
        <TabsContent value="chat" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                AI Assistant
              </CardTitle>
              <CardDescription>
                Ask questions about HR, payroll, employees, or any business data
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Chat messages */}
              <div className="h-[400px] overflow-y-auto space-y-4 p-4 bg-muted/30 rounded-lg">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                    <Brain className="h-12 w-12 mb-4 opacity-50" />
                    <p>Start a conversation with the AI assistant</p>
                    <p className="text-sm mt-2">
                      Try asking: "How many employees do we have?" or "What's our payroll summary?"
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex',
                        msg.role === 'user' ? 'justify-end' : 'justify-start'
                      )}
                    >
                      <div
                        className={cn(
                          'max-w-[80%] rounded-lg px-4 py-2',
                          msg.role === 'user'
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted'
                        )}
                      >
                        <p className="text-sm">{msg.content}</p>
                        <span className="text-xs opacity-70">
                          {msg.timestamp.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  ))
                )}
                {chatMutation.isPending && (
                  <div className="flex justify-start">
                    <div className="bg-muted rounded-lg px-4 py-2">
                      <div className="flex items-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span className="text-sm">Thinking...</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Input area */}
              <div className="flex gap-2">
                <Textarea
                  placeholder="Ask anything about your HR data..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  className="min-h-[60px]"
                />
                <Button
                  onClick={handleSendMessage}
                  disabled={chatMutation.isPending || !question.trim()}
                  size="lg"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Analysis Tab */}
        <TabsContent value="analyze" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Ask a Question</CardTitle>
                <CardDescription>
                  Get AI-powered insights about specific topics
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Select value={domain} onValueChange={setDomain}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select domain" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hr">HR & Employees</SelectItem>
                    <SelectItem value="payroll">Payroll & Compensation</SelectItem>
                    <SelectItem value="performance">Performance & Goals</SelectItem>
                  </SelectContent>
                </Select>

                <Textarea
                  placeholder="e.g., What departments have the highest turnover?"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  className="min-h-[100px]"
                />

                <Button
                  onClick={handleAnalyze}
                  disabled={analysisMutation.isPending || !question.trim()}
                  className="w-full"
                >
                  {analysisMutation.isPending ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Brain className="h-4 w-4 mr-2" />
                      Analyze
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>AI Response</CardTitle>
              </CardHeader>
              <CardContent>
                {analysisMutation.data ? (
                  <div className="space-y-4">
                    <div className="prose prose-sm max-w-none">
                      <p>{analysisMutation.data.answer}</p>
                    </div>

                    {analysisMutation.data.insights && (
                      <div>
                        <h4 className="font-semibold flex items-center gap-2 mb-2">
                          <Lightbulb className="h-4 w-4 text-yellow-500" />
                          Key Insights
                        </h4>
                        <ul className="space-y-1">
                          {analysisMutation.data.insights.map((insight, i) => (
                            <li key={i} className="text-sm text-muted-foreground">
                              • {insight}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysisMutation.data.suggestions && (
                      <div>
                        <h4 className="font-semibold mb-2">Suggestions</h4>
                        <ul className="space-y-1">
                          {analysisMutation.data.suggestions.map((suggestion, i) => (
                            <li key={i} className="text-sm text-muted-foreground">
                              • {suggestion}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysisMutation.data.confidence && (
                      <Badge variant="outline">
                        Confidence: {Math.round(analysisMutation.data.confidence * 100)}%
                      </Badge>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-[200px] text-muted-foreground">
                    <BarChart3 className="h-12 w-12 mb-4 opacity-50" />
                    <p>Ask a question to see AI analysis</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Predictions Tab */}
        <TabsContent value="predictions" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-orange-500" />
                  Attrition Risk
                </CardTitle>
              </CardHeader>
              <CardContent>
                {attritionQuery.isLoading ? (
                  <Skeleton className="h-[200px]" />
                ) : attritionQuery.data ? (
                  <div className="space-y-4">
                    <div className="text-center">
                      <div className="text-4xl font-bold text-orange-500">
                        {attritionQuery.data.highRiskCount}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        High Risk Employees
                      </p>
                    </div>

                    <div>
                      <h4 className="font-semibold mb-2">Top Risk Factors</h4>
                      <ul className="space-y-1">
                        {attritionQuery.data.factors.slice(0, 5).map((factor, i) => (
                          <li key={i} className="text-sm flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-orange-500" />
                            {factor}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Unable to load predictions</AlertTitle>
                    <AlertDescription>
                      AI prediction service temporarily unavailable
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle>High Risk Employees</CardTitle>
                <CardDescription>
                  Employees predicted to have elevated attrition risk
                </CardDescription>
              </CardHeader>
              <CardContent>
                {attritionQuery.isLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-16" />
                    ))}
                  </div>
                ) : attritionQuery.data?.predictions ? (
                  <div className="space-y-3">
                    {attritionQuery.data.predictions.slice(0, 5).map((emp) => (
                      <div
                        key={emp.id}
                        className="flex items-center justify-between p-3 border rounded-lg"
                      >
                        <div>
                          <p className="font-medium">{emp.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {emp.department}
                          </p>
                        </div>
                        <div className="text-right">
                          <Badge
                            variant={
                              emp.riskScore > 0.7
                                ? 'destructive'
                                : emp.riskScore > 0.4
                                ? 'secondary'
                                : 'outline'
                            }
                          >
                            {Math.round(emp.riskScore * 100)}% Risk
                          </Badge>
                          <p className="text-xs text-muted-foreground mt-1">
                            {emp.factors[0]}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-center py-8">
                    No prediction data available
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {attritionQuery.data?.recommendations && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lightbulb className="h-5 w-5 text-yellow-500" />
                  AI Recommendations
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 md:grid-cols-2">
                  {attritionQuery.data.recommendations.map((rec, i) => (
                    <div key={i} className="p-3 bg-muted rounded-lg">
                      <p className="text-sm">{rec}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Reports Tab */}
        <TabsContent value="reports" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Generate AI Report</CardTitle>
              <CardDescription>
                Create intelligent reports with AI-powered analysis
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-4">
                {[
                  { id: 'hr_summary', label: 'HR Summary', icon: Users },
                  { id: 'payroll_analysis', label: 'Payroll Analysis', icon: BarChart3 },
                  { id: 'performance_review', label: 'Performance Review', icon: TrendingUp },
                  { id: 'attendance_analysis', label: 'Attendance Analysis', icon: FileText },
                ].map((report) => (
                  <Button
                    key={report.id}
                    variant={reportType === report.id ? 'default' : 'outline'}
                    className="h-24 flex-col gap-2"
                    onClick={() => setReportType(report.id)}
                  >
                    <report.icon className="h-6 w-6" />
                    {report.label}
                  </Button>
                ))}
              </div>

              <Button
                onClick={() => reportMutation.mutate(reportType)}
                disabled={reportMutation.isPending}
                className="w-full"
              >
                {reportMutation.isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                    Generating Report...
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4 mr-2" />
                    Generate Report
                  </>
                )}
              </Button>

              {reportMutation.data && (
                <div className="mt-6 p-4 border rounded-lg">
                  <h3 className="font-semibold mb-4">Generated Report</h3>
                  <div className="prose prose-sm max-w-none">
                    <p>{reportMutation.data.summary}</p>
                  </div>
                  {reportMutation.data.insights && (
                    <div className="mt-4">
                      <h4 className="font-semibold mb-2">Key Insights</h4>
                      <ul className="space-y-1">
                        {reportMutation.data.insights.map((insight: string, i: number) => (
                          <li key={i} className="text-sm">{insight}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Sentiment Tab */}
        <TabsContent value="sentiment" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Overall Sentiment</CardTitle>
              </CardHeader>
              <CardContent>
                {sentimentQuery.isLoading ? (
                  <Skeleton className="h-[150px]" />
                ) : sentimentQuery.data ? (
                  <div className="text-center">
                    <div
                      className={cn(
                        'text-5xl font-bold',
                        sentimentQuery.data.overallSentiment === 'positive'
                          ? 'text-green-500'
                          : sentimentQuery.data.overallSentiment === 'negative'
                          ? 'text-red-500'
                          : 'text-yellow-500'
                      )}
                    >
                      {sentimentQuery.data.overallSentiment === 'positive'
                        ? '😊'
                        : sentimentQuery.data.overallSentiment === 'negative'
                        ? '😟'
                        : '😐'}
                    </div>
                    <p className="text-lg font-medium capitalize mt-2">
                      {sentimentQuery.data.overallSentiment}
                    </p>
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground">
                    Unable to analyze sentiment
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-green-600">Positives</CardTitle>
              </CardHeader>
              <CardContent>
                {sentimentQuery.data?.positives ? (
                  <ul className="space-y-2">
                    {sentimentQuery.data.positives.map((item: string, i: number) => (
                      <li key={i} className="text-sm flex items-start gap-2">
                        <span className="text-green-500">✓</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Skeleton className="h-[100px]" />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-red-600">Concerns</CardTitle>
              </CardHeader>
              <CardContent>
                {sentimentQuery.data?.concerns ? (
                  <ul className="space-y-2">
                    {sentimentQuery.data.concerns.map((item: string, i: number) => (
                      <li key={i} className="text-sm flex items-start gap-2">
                        <span className="text-red-500">!</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Skeleton className="h-[100px]" />
                )}
              </CardContent>
            </Card>
          </div>

          {sentimentQuery.data?.topThemes && (
            <Card>
              <CardHeader>
                <CardTitle>Top Themes</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {sentimentQuery.data.topThemes.map((theme: string, i: number) => (
                    <Badge key={i} variant="secondary">
                      {theme}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
