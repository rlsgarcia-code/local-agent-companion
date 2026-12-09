import assert from "node:assert/strict";

type WireSchema = {
  type?: string;
  properties?: Record<string, WireSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: WireSchema;
  anyOf?: WireSchema[];
  $ref?: string;
  $defs?: Record<string, WireSchema>;
};

export type StructuredFormat = { name: string; strict: boolean; schema: WireSchema };

export function assertStrictStructuredFormat({ name, strict, schema }: StructuredFormat) {
  assert.equal(strict, true, name);
  assert.equal(schema.type, "object", name);

  function check(node: WireSchema, location: string) {
    assert.ok(!Object.hasOwn(node, "default"), location);
    if (node.$ref) assert.deepEqual(Object.keys(node), ["$ref"], location);
    if (node.type === "object") {
      assert.equal(node.additionalProperties, false, location);
      assert.deepEqual([...(node.required ?? [])].sort(), Object.keys(node.properties ?? {}).sort(), location);
    }
    for (const [key, property] of Object.entries(node.properties ?? {})) check(property, `${location}.properties.${key}`);
    for (const [key, definition] of Object.entries(node.$defs ?? {})) check(definition, `${location}.$defs.${key}`);
    if (node.items) check(node.items, `${location}.items`);
    node.anyOf?.forEach((branch, index) => check(branch, `${location}.anyOf[${index}]`));
  }
  check(schema, name);
  if (name === "task_contract" || name === "uncertainty_review") {
    const target = schema.properties?.target;
    assert.deepEqual(target?.anyOf?.map(branch => branch.type), ["string", "null"], `${name}.target`);
  }
}
