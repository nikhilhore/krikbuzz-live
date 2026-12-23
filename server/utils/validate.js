const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function checkSignup(body) {
    const { email, password, name } = body ?? {};

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (cleanEmail.length > 254 || !EMAIL.test(cleanEmail) || /\p{Cc}/u.test(cleanEmail)) {
        return { error: 'Enter a valid email address' };
    }

    const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    if (cleanName.length > 50 || !/[\p{L}\p{N}]/u.test(cleanName) || /\p{Cc}/u.test(cleanName)) {
        return { error: 'Name must be 1-50 characters and include a letter or number' };
    }

    if (typeof password !== 'string' || password.length < 8
        || Buffer.byteLength(password) > 72 || !password.trim()) {
        return { error: 'Password must be 8-72 characters' };
    }

    return { email: cleanEmail, name: cleanName, password };
}