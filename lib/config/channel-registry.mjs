import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

let _cached = null;

export function loadChannelRegistry({ registryPath = 'config/channel-registry.json', schemaPath = 'schemas/channel-registry.schema.json' } = {}) {
  if (_cached) return _cached;
  const reg = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  if (!validate(reg)) throw new Error(`ERR_CHANNEL_REGISTRY_INVALID: ${JSON.stringify(validate.errors)}`);
  _cached = Object.freeze(reg);
  return _cached;
}

export function getChannelEntry(platformKey) {
  const reg = loadChannelRegistry();
  const base = platformKey.replace(/_(shorts|long)$/, '');
  if ((reg.banned_platforms || []).includes(base)) throw new Error(`ERR_BANNED_PLATFORM_${base}`);
  const entry = reg.channels[base];
  if (!entry) throw new Error(`ERR_UNKNOWN_PLATFORM_${platformKey}`);
  return entry;
}
