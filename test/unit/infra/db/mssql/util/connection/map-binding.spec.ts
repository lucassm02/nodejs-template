import { TYPES } from 'tedious';

import { mapBinding } from '@/infra/db/mssql/util/connection/map-binding';

describe('mapBinding', () => {
  it('sends ASCII text as VARCHAR', () => {
    expect(mapBinding('PRT-123')).toEqual({
      value: 'PRT-123',
      type: TYPES.VarChar
    });
  });

  it.each(['João', '日本', 'ok 👍'])('keeps %s as NVARCHAR', (value) => {
    expect(mapBinding(value)).toBeUndefined();
  });

  it.each([1, true, null, undefined, new Date()])(
    'leaves non-text values (%p) to the driver',
    (value) => {
      expect(mapBinding(value)).toBeUndefined();
    }
  );
});
