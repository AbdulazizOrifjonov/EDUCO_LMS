import { describe, it, expect, beforeEach } from 'vitest';
import { supabase, matchesFilter } from '../src/lib/supabase';
import { localStore } from '../src/lib/localStore';

describe('matchesFilter', () => {
  it('handles ilike case-insensitively with % wildcards', () => {
    expect(matchesFilter('Payroll Export', 'ilike', '%payroll%')).toBe(true);
    expect(matchesFilter('Grades', 'ilike', '%payroll%')).toBe(false);
    expect(matchesFilter(null, 'ilike', '%x%')).toBe(false);
  });

  it('handles is with null/true/false literals', () => {
    expect(matchesFilter(undefined, 'is', 'null')).toBe(true);
    expect(matchesFilter(false, 'is', 'false')).toBe(true);
    expect(matchesFilter(true, 'is', 'false')).toBe(false);
    expect(matchesFilter(true, 'is', 'true')).toBe(true);
  });

  it('handles eq, neq and in', () => {
    expect(matchesFilter(5, 'eq', '5')).toBe(true);
    expect(matchesFilter(undefined, 'eq', 'undefined')).toBe(false);
    expect(matchesFilter('a', 'neq', 'b')).toBe(true);
    expect(matchesFilter('b', 'in', '(a,b,c)')).toBe(true);
  });
});

describe('mock query builder or()/not()', () => {
  beforeEach(() => {
    localStore.setItem('educo_db_audit_logs', [
      { id: 'a1', action: 'CREATE_GROUP', target: 'group:1', created_at: '2026-01-01T10:00:00Z' },
      { id: 'a2', action: 'UPDATE_PAYROLL', target: 'payroll:7', created_at: '2026-01-02T10:00:00Z' },
      { id: 'a3', action: 'PAY_SALARY', target: 'teacher:3', created_at: '2026-01-03T10:00:00Z' },
      { id: 'a4', action: 'DELETE_USER', target: null, created_at: '2026-01-04T10:00:00Z' },
    ]);
  });

  it('not(ilike) excludes matching rows (admin audit view)', async () => {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .not('target', 'ilike', '%payroll%')
      .not('action', 'ilike', '%payroll%')
      .not('action', 'ilike', '%salary%');
    expect(error).toBeFalsy();
    expect(data.map((r) => r.id).sort()).toEqual(['a1', 'a4']);
  });

  it('or() supports ilike search terms', async () => {
    const { data } = await supabase.from('audit_logs').select('*').or('action.ilike.%group%,target.ilike.%group%');
    expect(data.map((r) => r.id)).toEqual(['a1']);
  });
});
