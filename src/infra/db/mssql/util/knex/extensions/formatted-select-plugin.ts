import k from 'knex';

const DELIMITER = '.#@KNEX@#.';

function getValuesPath(object: object) {
  const paths: { path: string; value: unknown }[] = [];

  function getPath(object: object, previousPath?: string) {
    return Object.entries(object).forEach(([key, value]) => {
      const path = previousPath ? [previousPath, key].join(DELIMITER) : key;

      if (typeof value === 'object' && !(value instanceof Date)) {
        getPath(value, path);
        return;
      }

      paths.push({ path, value });
    });
  }

  getPath(object);

  return paths;
}

function transformResponse(response: object[] | object) {
  function parseValue(item: object) {
    if (typeof item !== 'object') return item;
    const object: Record<string, unknown> = {};
    const entries = Object.entries(item);

    for (const [key, value] of entries) {
      if (key.includes(DELIMITER)) {
        const pathChunks = key.split(DELIMITER);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        pathChunks.reduce((acc: Record<string, any>, curr, index) => {
          if (typeof acc === 'undefined') acc = {};

          if (pathChunks.length === index + 1) {
            acc[curr] = value;
          }

          if (typeof acc[curr] === 'undefined') acc[curr] = {};

          return acc[curr];
        }, object);

        continue;
      }

      object[key] = value;
    }

    return object;
  }

  if (Array.isArray(response)) return response.map(parseValue);

  return parseValue(response);
}

function hasNestedColumns(data: unknown) {
  const sample = Array.isArray(data) ? data[0] : data;

  if (!sample || typeof sample !== 'object') return false;

  return Object.keys(sample).some((key) => key.includes(DELIMITER));
}

// Nesting runs in postProcessResponse, which knex applies to every query of the
// instance, including the ones made inside a transaction or without calling the
// instance as a function.
function withNestedResponse(config: k.Knex.Config): k.Knex.Config {
  if (typeof config !== 'object') return config;

  const { postProcessResponse } = config;

  return {
    ...config,
    postProcessResponse(result, queryContext) {
      const response = hasNestedColumns(result)
        ? transformResponse(result)
        : result;

      return postProcessResponse
        ? postProcessResponse(response, queryContext)
        : response;
    }
  };
}

export function formattedSelectPlugin(knex: typeof k) {
  knex.QueryBuilder.extend('formattedSelect', function (schema: object) {
    const paths = getValuesPath(schema);
    const entries = paths.map(({ path, value }) => [path, value]);
    const selectObject = Object.fromEntries(entries);
    return this.select(selectObject);
  });

  const knexProxy = new Proxy(knex, {
    apply(target, _, [config]) {
      return target(withNestedResponse(config));
    }
  });

  return knexProxy;
}
