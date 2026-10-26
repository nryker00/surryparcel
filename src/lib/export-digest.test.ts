import { describe, expect, it } from 'vitest';
import { buildDigest, exportCutoff } from './export-digest';

describe('export digest', () => {
  it('sends nothing when there are no notes or files', () => {
    expect(buildDigest([], [])).toBeNull();
  });

  it('only exports items at least 24 hours old', () => {
    const now = Date.parse('2026-10-26T12:00:00Z');
    expect(exportCutoff(now)).toBe('2026-10-25T12:00:00.000Z');
  });

  it('groups all parcels into one digest', () => {
    const d = buildDigest(
      [{ parcel_id: 'A', parcel_address: '1 Main', body: 'n1', tags: null }, { parcel_id: 'B', parcel_address: null, body: 'n2', tags: ['Visited'] }],
      [{ parcel_id: 'A', name: 'photo.jpg', url: 'https://x' }],
    );
    expect(d).toHaveLength(2);
    expect(d![0]).toMatchObject({ parcelId: 'A', address: '1 Main', files: [{ name: 'photo.jpg' }] });
  });
});
