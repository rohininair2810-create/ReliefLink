function stripMongoMeta(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stripMongoMeta);
  if (typeof value === 'object') {
    if (typeof value.toObject === 'function') {
      return stripMongoMeta(value.toObject({ virtuals: false }));
    }
    const result = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '_id' || k === '__v') continue;
      if (v !== undefined) {
        result[k] = stripMongoMeta(v);
      }
    }
    return result;
  }
  return value;
}

function cleanDoc(doc) {
  if (!doc) return null;
  return stripMongoMeta(doc);
}

function cleanDocs(docs) {
  if (!Array.isArray(docs)) return [];
  return docs.map((d) => cleanDoc(d));
}

function applyCleanJsonTransform(schema) {
  schema.set('toJSON', {
    virtuals: false,
    versionKey: false,
    transform(_doc, ret) {
      return stripMongoMeta(ret);
    },
  });
  schema.set('toObject', {
    virtuals: false,
    versionKey: false,
    transform(_doc, ret) {
      return stripMongoMeta(ret);
    },
  });
  return schema;
}

module.exports = {
  cleanDoc,
  cleanDocs,
  applyCleanJsonTransform,
};
