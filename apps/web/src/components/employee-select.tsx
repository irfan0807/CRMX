'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { employeesApi } from '@/lib/api';
import { Input } from '@/components/ui/input';

export interface EmployeeOption {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber?: string;
}

/** Finds a person by typing part of their name, email or number, in companies of any size. */
export function EmployeeSelect({
  id,
  value,
  onChange,
  exclude = [],
  placeholder = 'Type a name',
}: {
  id: string;
  value: EmployeeOption | null;
  onChange: (person: EmployeeOption | null) => void;
  exclude?: string[];
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ['employee-options', text],
    queryFn: () => employeesApi.getAll({ search: text || undefined, limit: 10 }).then((r) => (r.data?.data || []) as EmployeeOption[]),
    enabled: open,
  });
  const people = (data || []).filter((p) => !exclude.includes(p.id));
  const name = (p: EmployeeOption) => `${p.firstName} ${p.lastName}`;

  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        autoComplete="off"
        placeholder={placeholder}
        value={open || !value ? text : name(value)}
        onFocus={() => { setText(''); setOpen(true); }}
        onChange={(e) => { setText(e.target.value); setOpen(true); if (value) onChange(null); }}
      />
      {open && (
        <ul id={`${id}-options`} role="listbox" className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-md">
          {people.map((p) => (
            <li key={p.id} role="option" aria-selected={value?.id === p.id}>
              <button
                type="button"
                className="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                onClick={() => { onChange(p); setOpen(false); }}
              >
                {name(p)} <span className="text-muted-foreground">{p.employeeNumber}</span>
              </button>
            </li>
          ))}
          {people.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">{isFetching ? 'Looking…' : 'Nobody found'}</li>}
        </ul>
      )}
    </div>
  );
}
