import { Star } from 'lucide-react';
import { Label } from '@/components/ui/label';

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber?: string;
}

export const fullName = (p?: Person | null) => (p ? `${p.firstName} ${p.lastName}` : 'Former employee');
export const asList = (body: any) => (Array.isArray(body) ? body : body?.data || []);

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex gap-0.5" role="img" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`h-4 w-4 ${n <= Math.round(rating) ? 'fill-yellow-500 text-yellow-500' : 'text-muted-foreground'}`} />
      ))}
    </span>
  );
}

export function RatingInput({ id, value, onChange }: { id: string; value: number; onChange: (rating: number) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Rating</legend>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <Label key={n} htmlFor={`${id}-${n}`} className="cursor-pointer p-1" title={`${n} out of 5`}>
            <input id={`${id}-${n}`} type="radio" name={id} className="peer sr-only" checked={value === n} onChange={() => onChange(n)} aria-label={`${n} out of 5`} />
            <Star className={`h-6 w-6 rounded peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${n <= value ? 'fill-yellow-500 text-yellow-500' : 'text-muted-foreground'}`} />
          </Label>
        ))}
      </div>
    </fieldset>
  );
}
