import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LocalManagerAuth } from '../server/local/auth.ts';
const migration = readFileSync(new URL('../database/migrations/0001_dawacost_next.sql', import.meta.url), 'utf8');
test('manager setup is one-time and session tokens are signed and time-limited', () => {
    const directory = mkdtempSync(join(tmpdir(), 'dawacost-auth-'));
    const db = new DatabaseSync(':memory:');
    db.exec(migration);
    try {
        const auth = new LocalManagerAuth(db, directory);
        assert.equal(auth.isConfigured(), false);
        auth.setup('manager', '12345678');
        assert.equal(auth.isConfigured(), true);
        assert.throws(() => auth.setup('other', 'AnotherPass123'), /manager_already_configured/);
        const token = auth.login('manager', '12345678', '127.0.0.1');
        assert.equal(auth.verify(token)?.username, 'manager');
        assert.equal(auth.verify(`${token}x`), null);
        const expired = auth.login('manager', '12345678', '127.0.0.1', new Date(Date.now() - 9 * 60 * 60 * 1000));
        assert.equal(auth.verify(expired), null);
    }
    finally {
        db.close();
        rmSync(directory, { recursive: true, force: true });
    }
});
test('manager setup requires at least eight numeric digits', () => {
    const directory = mkdtempSync(join(tmpdir(), 'dawacost-auth-password-'));
    const db = new DatabaseSync(':memory:');
    db.exec(migration);
    try {
        const auth = new LocalManagerAuth(db, directory);
        assert.throws(() => auth.setup('manager', '1234567'), /weak_password/);
        assert.throws(() => auth.setup('manager', '1234567a'), /weak_password/);
        auth.setup('manager', '12345678');
        assert.equal(auth.isConfigured(), true);
    }
    finally {
        db.close();
        rmSync(directory, { recursive: true, force: true });
    }
});
