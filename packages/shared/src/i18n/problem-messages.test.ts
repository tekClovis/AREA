import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import en from './en.json' with { type: 'json' };
import fr from './fr.json' with { type: 'json' };
import { oauthErrorMessageKey, problemMessageKey } from './index.ts';

const apiMd = readFileSync(
  resolve(import.meta.dirname, '../../../../docs/architecture/api.md'),
  'utf8',
);

const section4 = apiMd.split('## 4. Errors')[1]!.split('\n## 5.')[0]!;
const [typesPart, keysPart] = section4.split(/^\| `\?error=` key/m);

const problemTypes = [
  ...typesPart!.matchAll(/^\| `([a-z][a-z0-9-]*)` \| \d{3} \|/gm),
].map((m) => m[1]!);
const oauthKeys = [...keysPart!.matchAll(/^\| `([a-z][a-z0-9-]*)` \|/gm)].map(
  (m) => m[1]!,
);

describe('api.md parsing', () => {
  it('finds the §4 types and ?error= keys', () => {
    assert.ok(problemTypes.includes('internal'));
    assert.ok(problemTypes.length >= 11);
    assert.ok(oauthKeys.includes('invalid-state'));
    assert.ok(oauthKeys.length >= 4);
  });
});

for (const [lang, messages] of Object.entries({ en, fr })) {
  const errors = messages.errors as Record<string, string>;
  const oauthErrors = messages.oauthErrors as Record<string, string>;

  describe(`${lang} messages`, () => {
    for (const type of problemTypes) {
      it(`has a message for /errors/${type}`, () => {
        assert.ok(errors[type]?.trim());
      });
    }
    for (const key of oauthKeys) {
      it(`has a message for ?error=${key}`, () => {
        assert.ok(oauthErrors[key]?.trim());
      });
    }
    it('has no message for a type that api.md does not document', () => {
      assert.deepEqual(Object.keys(errors).sort(), [...problemTypes].sort());
      assert.deepEqual(Object.keys(oauthErrors).sort(), [...oauthKeys].sort());
    });
  });
}

it('en and fr have exactly the same keys', () => {
  assert.deepEqual(
    Object.keys(fr.errors).sort(),
    Object.keys(en.errors).sort(),
  );
  assert.deepEqual(
    Object.keys(fr.oauthErrors).sort(),
    Object.keys(en.oauthErrors).sort(),
  );
});

describe('problemMessageKey', () => {
  it('strips the /errors/ prefix', () => {
    assert.equal(
      problemMessageKey('/errors/email-taken'),
      'errors.email-taken',
    );
  });
  it('falls back to internal for an unknown type', () => {
    assert.equal(
      problemMessageKey('/errors/does-not-exist'),
      'errors.internal',
    );
  });
});

describe('oauthErrorMessageKey', () => {
  it('maps a known key', () => {
    assert.equal(
      oauthErrorMessageKey('access-denied'),
      'oauthErrors.access-denied',
    );
  });
  it('falls back to provider-error for an unknown key', () => {
    assert.equal(
      oauthErrorMessageKey('whatever'),
      'oauthErrors.provider-error',
    );
  });
  it('ignores inherited names', () => {
    assert.equal(
      oauthErrorMessageKey('toString'),
      'oauthErrors.provider-error',
    );
  });
});
