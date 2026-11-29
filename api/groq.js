export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { messages, provider = 'agnes' } = req.body || {};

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
    return res.status(500).json({
      error: provider === 'deepseek'
        ? 'Clé Deepseek manquante (DEEPSEEK_API_KEY)'
        : 'Clé API manquante (GROQ_API_KEY)'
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

    if (!r.ok) {
      return res.status(r.status).json({
        error: data.error?.message || data.error || 'Erreur API',
        detail: data
      });
    }

    res.status(200).json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
