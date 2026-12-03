import { describe, it, expect, beforeEach } from 'vitest';
import { localStore } from '../src/lib/localStore';
import { findScheduleConflicts, normalizeRoom, toDayNumbers } from '../src/utils/scheduleConflict';

const existing = [
  { id: 's1', group_id: 'g-a', day_of_week: 1, start_time: '09:30:00', end_time: '11:00:00', room: 'Xona 105', teacher_id: 't1' },
  { id: 's2', group_id: 'g-b', day_of_week: 2, start_time: '14:00:00', end_time: '15:30:00', room: '201', teacher_id: 't2' },
];

describe('findScheduleConflicts', () => {
  it('flags the same teacher at an overlapping time on a shared day', () => {
    const c = findScheduleConflicts({ groupId: 'g-x', teacherId: 't1', room: '300', days: [1, 3, 5], startTime: '10:00', endTime: '11:30' }, existing);
    expect(c.map((x) => x.type)).toEqual(['teacher']);
  });

  it('treats "Xona 105", "105-xona" and "105" as one room', () => {
    expect(normalizeRoom('Xona 105')).toBe(normalizeRoom('105-xona'));
    const c = findScheduleConflicts({ groupId: 'g-x', teacherId: 't9', room: '105-xona', days: [1], startTime: '09:00', endTime: '10:00' }, existing);
    expect(c.map((x) => x.type)).toEqual(['room']);
  });

  it('allows back-to-back lessons and other days', () => {
    expect(findScheduleConflicts({ groupId: 'g-x', teacherId: 't1', room: '105', days: [1], startTime: '11:00', endTime: '12:30' }, existing)).toEqual([]);
    expect(findScheduleConflicts({ groupId: 'g-x', teacherId: 't1', room: '105', days: [3], startTime: '09:30', endTime: '11:00' }, existing)).toEqual([]);
  });

  it('normalises day names', () => {
    expect(toDayNumbers(['mon', 'Chorshanba', 5, 'yak'])).toEqual([1, 3, 5, 7]);
  });
});

describe('saveSchedulePattern refuses clashes', () => {
  beforeEach(() => {
    localStore.setItem('educo_db_groups', [
      { id: 'g-a', name: 'Matematika 1.1', teacher_id: 't1', room: '105', status: 'active' },
      { id: 'g-b', name: 'Matematika 1.2', teacher_id: 't1', room: '106', status: 'active' },
    ]);
    localStore.setItem('educo_db_lesson_schedules', [existing[0]]);
  });

  it('throws when the teacher is already teaching then', () => {
    expect(() =>
      localStore.saveSchedulePattern({ groupId: 'g-b', pattern: 'odd', startTime: '10:00', endTime: '11:00', room: '106' })
    ).toThrow(/Ustoz bu vaqtda band/);
    expect(localStore.getItem('educo_db_lesson_schedules', [])).toHaveLength(1);
  });

  it('saves a free slot and lets a group re-save its own slot', () => {
    localStore.saveSchedulePattern({ groupId: 'g-b', pattern: 'even', startTime: '10:00', endTime: '11:00', room: '106' });
    expect(() =>
      localStore.saveSchedulePattern({ groupId: 'g-a', pattern: 'odd', startTime: '09:30', endTime: '11:00', room: '105' })
    ).not.toThrow();
  });
});
