import k from 'knex';

import { getCurrentDrive } from '../utils';

const ALLOWED_DRIVERS = ['MSSQL'];

// whereVarchar(column, value) compares a VARCHAR column with a parameter cast
// to VARCHAR, so the conversion happens on the parameter and the index of the
// column can still be used for a seek. mapBinding already covers ASCII text;
// this covers the rest (accents, for instance) where the column is known to be
// VARCHAR. 8000 is the largest VARCHAR length, so the value is never truncated
// into matching another row. Outside MSSQL, or for a null value, it is a plain
// where.
export const VARCHAR_PARAMETER = 'CAST(? AS VARCHAR(8000))';

export function whereVarcharPlugin(knex: typeof k) {
  knex.QueryBuilder.extend(
    'whereVarchar',
    function (column: string, value: string | number | null) {
      if (
        value === null ||
        value === undefined ||
        !ALLOWED_DRIVERS.includes(getCurrentDrive(this.client.config))
      )
        return this.where(column, value);

      return this.whereRaw(`?? = ${VARCHAR_PARAMETER}`, [column, value]);
    }
  );

  return knex;
}
