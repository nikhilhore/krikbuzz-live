import jwt from 'jsonwebtoken';

export function requireAuth(req, res, next) {
    const [type, token] = (req.headers.authorization || '').split(' ');

    if (type !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'Login required' });
    }

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (err) {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }

    next();
}

export function requireRole(role) {
    return (req, res, next) => {
        if (req.user.role !== role) {
            return res.status(403).json({ error: 'Not allowed' });
        }

        next();
    }
}