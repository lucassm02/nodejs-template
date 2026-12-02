import { TYPES } from 'tedious';

// The driver sends every text parameter as NVARCHAR. Compared with a VARCHAR
// column under a SQL collation (SQL_Latin1_General_CP1_CI_AS), SQL Server
// converts the column row by row and scans the index instead of seeking it.
// ASCII-only text (ids, UUIDs, codes, hashes, documents, dates) goes as
// VARCHAR: lossless against VARCHAR and NVARCHAR columns alike. Any other text
// keeps NVARCHAR, so nothing outside the code page of a column (accents in a
// non-Latin collation, emoji) is lost on the way in.
// eslint-disable-next-line no-control-regex
const ASCII_ONLY = /^[\x00-\x7F]*$/;

export const mapBinding = (value: unknown) =>
  typeof value === 'string' && ASCII_ONLY.test(value)
    ? { value, type: TYPES.VarChar }
    : undefined;
