import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGO = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const KEY_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

//** Generic error */
export class TokenCipherError extends Error {
    constructor() {
        super('Invalid encrypted token');
        this.name = 'TokenCipherError';
    }
}

export interface Keyring {
    activeKeyId: string;
    keys: ReadonlyMap<string, Buffer>;
}

/** "v1:<base64>,v2:<base64>" + active id -> validated Keyring. */
export function parseKeyring(raw: string, activeKeyId: string): Keyring {
    const keys = new Map<string, Buffer>();
    for (const entry of raw.split(',')) {
        const [kid, b64, extra] = entry.trim().split(':');
        if (!kid || !b64 || extra !== undefined || !KEY_ID_RE.test(kid)) {
            throw new Error('Invalid key entry');
        }
        const key = Buffer.from(
            b64,
            'base64'
        );
        if (key.length !== KEY_LENGTH)
            throw new Error(`Key "${kid}" must be 32 bytes`);
        if (keys.has(kid))
            throw new Error(`Duplicate key id "${kid}"`);
        keys.set(
            kid,
            key
        );
    }
    if (!keys.has(activeKeyId))
        throw new Error('Active key id is not in the keyring');
    return { activeKeyId, keys };
}

export class TokenCipher {
    constructor(private readonly keyring: Keyring) {}

    /** Layout: [kidLen:1][kid][iv:12][ciphertext][tag:16] */
    encrypt(plaintext: string): Buffer {
        const kid = Buffer.from(
            this.keyring.activeKeyId,
            'utf8'
        );
        const header = Buffer.concat([
            Buffer.from([kid.length]),
            kid
        ]);
        const key = this.keyring.keys.get(this.keyring.activeKeyId)!;
        const iv = randomBytes(IV_LENGTH);
        const cipher = createCipheriv(ALGO,
            key,
            iv,
            { authTagLength: TAG_LENGTH }
        );
        cipher.setAAD(header);
        const ct = Buffer.concat([
            cipher.update(plaintext, 'utf8'),
            cipher.final()
        ]);
        return Buffer.concat([
            header,
            iv,
            ct,
            cipher.getAuthTag()
        ]);
    }

    decrypt(blob: Buffer): string {
        try {
            if (blob.length < 1)
                throw new TokenCipherError();
            const kidLen = blob[0]!;
            const headerEnd = 1 + kidLen;
            if (blob.length < headerEnd + IV_LENGTH + TAG_LENGTH)
                throw new TokenCipherError();
            const header = blob.subarray(0, headerEnd);
            const key = this.keyring.keys.get(
                blob.subarray(
                    1, 
                    headerEnd
                ).toString('utf8')
            );
            if (!key)
                throw new TokenCipherError();
            const iv = blob.subarray(
                headerEnd, 
                headerEnd + IV_LENGTH
            );
            const tag = blob.subarray(blob.length - TAG_LENGTH);
            const ct = blob.subarray(
                headerEnd + IV_LENGTH,
                blob.length - TAG_LENGTH
            );
            const decipher = createDecipheriv(
                ALGO,
                key,
                iv,
                { authTagLength: TAG_LENGTH }
            );
            decipher.setAAD(header);
            decipher.setAuthTag(tag);
            return Buffer.concat([
                decipher.update(ct),
                decipher.final()
            ]).toString('utf8');
        } catch {
            throw new TokenCipherError();
        }
    }

    /** True if the value is already on the active key (for crypto:reencrypt). */
    isCurrent(blob: Buffer): boolean {
        if (blob.length < 1)
            return false;
        const kidLen = blob[0]!;
        return blob.subarray(
            1,
            1 + kidLen
        ).toString('utf8') === this.keyring.activeKeyId;
    }

    /** Decrypt with whatever key the value names, re-encrypt with the active one. */
    reencrypt(blob: Buffer): Buffer {
        return this.encrypt(this.decrypt(blob));
    }
}