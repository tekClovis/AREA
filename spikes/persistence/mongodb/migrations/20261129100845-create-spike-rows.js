/**
 * Creates `spike_rows` with a $jsonSchema validator and its indexes.
 *
 * @param db {import('mongodb').Db}
 * @returns {Promise<void>}
 */
export const up = async (db) => {
  await db.createCollection("spike_rows", {
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["label", "dedup_key", "payload", "created_at"],
        additionalProperties: false,
        properties: {
          _id: { bsonType: "objectId" },
          label: { bsonType: "string", minLength: 1 },
          dedup_key: { bsonType: "string", minLength: 1 },
          payload: { bsonType: "object" },
          created_at: { bsonType: "date" },
        },
      },
    },
    validationLevel: "strict",
    validationAction: "error",
  });

  const rows = db.collection("spike_rows");
  // Unique key: the same occurrence can never be stored twice (hook dedup).
  await rows.createIndex({ dedup_key: 1 }, { unique: true, name: "uniq_dedup_key" });
  await rows.createIndex({ created_at: -1 }, { name: "idx_created_at" });
};

/**
 * @param db {import('mongodb').Db}
 * @returns {Promise<void>}
 */
export const down = async (db) => {
  await db.collection("spike_rows").drop();
};
