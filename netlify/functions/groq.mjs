export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const body = await req.json();
  const { messages, provider = 'agnes' } = body || {};

  let key, url, model;

  if (provider === 'deepseek') {
    key = process.env.DEEPSEEK_API_KEY;
    url = 'https://api.deepseek.com/v1/chat/completions';
    model = 'deepseek-chat';
  } else {
    // Agnes (défaut)
    key = process.env.GROQ_API_KEY;
    url = 'https://apihub.agnes-ai.com/v1/chat/completions';
    model = 'agnes-2.5-flash';
  }

  if (!key) {
    return new Response(JSON.stringify({
      error: provider === 'deepseek'
        ? 'Clé Deepseek manquante (DEEPSEEK_API_KEY)'
        : 'Clé API manquante (GROQ_API_KEY)'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3
      })
    });

    const data = await r.json();

    return new Response(JSON.stringify(data), {
      status: r.ok ? 200 : r.status,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
