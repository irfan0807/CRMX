'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { performanceApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { Reviews } from './reviews';
import { Goals } from './goals';
import { Feedback } from './feedback';
import { Stars } from './shared';

interface Overview {
  pendingReviews: number;
  activeGoals: number;
  completedGoals: number;
  averageRating: number | null;
  ratedReviews: number;
  topPerformers: Array<{ id: string; firstName: string; lastName: string; title: string | null; rating: number; reviews: number }>;
}

export default function PerformancePage() {
  const { hasPermission } = useAuthStore();
  const [tab, setTab] = useState('reviews');
  const { data } = useQuery({
    queryKey: ['performance', 'overview'],
    queryFn: () => performanceApi.getOverview().then((r) => r.data as Overview),
  });
  const allGoals = (data?.activeGoals || 0) + (data?.completedGoals || 0);
  const scope = hasPermission('performance:manage') ? 'Across the company' : hasPermission('performance:write') ? 'You and your team' : 'Yours';

  const cards = [
    { title: 'Reviews to finish', value: data?.pendingReviews ?? '-', note: 'Not submitted yet' },
    { title: 'Active Goals', value: data?.activeGoals ?? '-', note: scope },
    { title: 'Avg. Rating', value: data?.averageRating ?? '-', note: data?.ratedReviews ? `From ${data.ratedReviews} ${data.ratedReviews === 1 ? 'review' : 'reviews'} this year` : 'No ratings yet this year' },
    { title: 'Goals Completed', value: data && allGoals > 0 ? `${Math.round((data.completedGoals / allGoals) * 100)}%` : '-', note: allGoals > 0 ? `${data?.completedGoals} of ${allGoals}` : 'No goals set yet' },
  ];

  return (
    <div className="flex flex-col">
      <Header title="Performance" subtitle="Goals, reviews and feedback" />
      <div className="flex-1 space-y-6 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {cards.map((c) => (
            <Card key={c.title}>
              <CardHeader className="pb-2">
                <CardDescription>{c.title}</CardDescription>
                <CardTitle className="text-3xl">{c.value}</CardTitle>
              </CardHeader>
              <CardContent><p className="text-xs text-muted-foreground">{c.note}</p></CardContent>
            </Card>
          ))}
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="reviews">Performance Reviews</TabsTrigger>
            <TabsTrigger value="goals">Goals & OKRs</TabsTrigger>
            <TabsTrigger value="feedback">360° Feedback</TabsTrigger>
          </TabsList>
          <TabsContent value="reviews" className="mt-6 space-y-6">
            <Reviews />
            {(data?.topPerformers || []).length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Star className="h-5 w-5" />Highest rated this year</CardTitle>
                  <CardDescription>Average of the reviews submitted this year, among the people you can see</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-3">
                  {data!.topPerformers.map((p) => (
                    <div key={p.id} className="rounded-lg border p-4 text-center">
                      <p className="font-semibold">{p.firstName} {p.lastName}</p>
                      <p className="mb-2 text-sm text-muted-foreground">{p.title || 'No job title set'}</p>
                      <div className="flex justify-center"><Stars rating={p.rating} /></div>
                      <p className="mt-1 text-sm">{p.rating} <span className="text-muted-foreground">from {p.reviews} {p.reviews === 1 ? 'review' : 'reviews'}</span></p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </TabsContent>
          <TabsContent value="goals" className="mt-6"><Goals /></TabsContent>
          <TabsContent value="feedback" className="mt-6"><Feedback /></TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
