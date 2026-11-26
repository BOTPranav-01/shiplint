import type { AuditPreset } from './types.ts';

export const AUDIT_PRESETS: AuditPreset[] = [
  {
    id: 'flagsmith-ab',
    label: 'Flagsmith Experiment',
    filename: 'checkoutExperiment.ts',
    badge: 'Flag Hygiene',
    description: 'A/B test setup with silent bucketing & event-flushing traps',
    code: `import flagsmith from '@flagsmith/flagsmith';

// Evaluates checkout CTA experiment on app boot
export async function initCheckoutExperiment() {
  const userId = 'anon_' + Math.random().toString(36).slice(2);
  await flagsmith.init({
    environmentID: 'env_prod_checkout_key',
    enableEvents: false,
  });

  await flagsmith.identify(userId);
  const ctaFlag = flagsmith.getExperimentFlag('checkout_cta');
  return ctaFlag?.variant ?? 'control';
}

export function onCheckoutComplete() {
  flagsmith.trackEvent('checkout_completed');
}
`,
  },
  {
    id: 'express-api',
    label: 'Express Payment API',
    filename: 'paymentRoute.ts',
    badge: 'Security',
    description: 'Checkout endpoint leaking stack traces & hardcoded fallback secrets',
    code: `import express from 'express';
const router = express.Router();

const STRIPE_SECRET = process.env.STRIPE_SECRET || 'sk_live_fallback_99812a';

router.post('/api/charge', async (req, res) => {
  try {
    const query = \`SELECT * FROM orders WHERE id = '\${req.body.orderId}'\`;
    const order = await db.raw(query);
    return res.json({ ok: true, order });
  } catch (err: any) {
    console.log('Charge error:', err);
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

export default router;
`,
  },
  {
    id: 'react-xss',
    label: 'React Profile Card',
    filename: 'ProfileBio.tsx',
    badge: 'React / XSS',
    description: 'Client component with XSS vector, unsafe links & unstable keys',
    code: `import React, { useEffect, useState } from 'react';

export function ProfileBio({ userId, links }: { userId: string; links: { url: string; label: string }[] }) {
  const [bioHtml, setBioHtml] = useState('');

  useEffect(() => {
    fetch(\`/api/users/\${userId}/bio\`).then((r) => r.text()).then(setBioHtml);
  }, [userId]);

  return (
    <div className="card">
      <div dangerouslySetInnerHTML={{ __html: bioHtml }} />
      <ul>
        {links.map((item, idx) => (
          <li key={idx}>
            <a href={item.url} target="_blank">{item.label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
`,
  },
  {
    id: 'dockerfile',
    label: 'Prod Dockerfile',
    filename: 'Dockerfile',
    badge: 'DevOps',
    description: 'Container build with mutable base tag, leaked secret & root runtime',
    code: `FROM node:latest
WORKDIR /app

ENV API_TOKEN=prod_super_secret_token_441

COPY package*.json ./
RUN npm install
COPY . .

RUN npm run build
EXPOSE 3000
CMD ["node", "dist/server.js"]
`,
  },
];
