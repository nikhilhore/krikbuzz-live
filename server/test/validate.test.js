import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSignup } from '../utils/validate.js';

const good = { email: 'fan@test.com', password: 'password123', name: 'Fan' };

test('accepts normal input and cleans it', () => {
    const result = checkSignup({ ...good, email: '  Fan+1@Test.co.in ', name: '  निखिल   H ' });
    assert.deepEqual(result, { email: 'fan+1@test.co.in', name: 'निखिल H', password: 'password123' });
});

test('rejects bad input', () => {
    const bad = {
        email: [undefined, 5, '', '@', 'a@b', 'a b@c.com', 'a@@c.com', 'a@c..com', `${'a'.repeat(250)}@c.com`],
        name: [undefined, 5, '', '   ', '!!!', 'a'.repeat(51), 'a\u0000b'],
        password: [undefined, 12345678, '', 'short12', '        ', 'a'.repeat(73)],
    };
    for (const [field, values] of Object.entries(bad)) {
        for (const value of values) {
            assert.ok(checkSignup({ ...good, [field]: value }).error, `${field}: ${value}`);
        }
    }
    assert.ok(checkSignup(undefined).error);
});