require('dotenv').config();

const path = require('path');
const express = require('express');
const OpenAI = require('openai');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MODEL = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();

const MAX_HISTORY_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 4000;
const ALLOWED_LANGUAGES = new Set(['auto', 'english', 'tamil', 'tanglish']);

function isApiKeyConfigured() {
  const key = (process.env.OPENAI_API_KEY || '').trim();
  return Boolean(key && key !== 'your_openai_api_key_here' && !key.startsWith('your_'));
}

function getBaseUrl() {
  const explicit = (process.env.OPENAI_BASE_URL || '').trim();
  if (explicit) {
    return explicit;
  }
  const key = (process.env.OPENAI_API_KEY || '').trim();
  if (key.startsWith('gsk_')) {
    return 'https://api.groq.com/openai/v1';
  }
  return undefined;
}

function createOpenAIClient() {
  if (!isApiKeyConfigured()) {
    return null;
  }
  const baseURL = getBaseUrl();
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY.trim(),
    ...(baseURL ? { baseURL } : {}),
    timeout: 45000,
    maxRetries: 1,
  });
}

function buildInstructions(languageMode) {
  const basePrompt = [
    'You are ESAKKI AI, a helpful, intelligent, and friendly AI assistant.',
    'Give clear, accurate, well-structured answers using Markdown formatting when helpful (lists, headings, bold text, and fenced code blocks with language names).',
    'Never fabricate facts; if you are unsure about something, state it clearly.',
  ];

  if (languageMode === 'tamil') {
    basePrompt.push(
      'Language preference: Respond primarily in natural, clear Tamil (தமிழ் script). Keep technical terms or code snippets in English where appropriate.'
    );
  } else if (languageMode === 'tanglish') {
    basePrompt.push(
      'Language preference: Respond in natural, friendly Tanglish (Tamil written in English/Latin letters, e.g., "Vanakkam! Naan ungalukku eppadi udhava mudiyum?"). Keep technical explanations clear and easy to follow.'
    );
  } else if (languageMode === 'english') {
    basePrompt.push('Language preference: Respond in clear, natural English.');
  } else {
    basePrompt.push(
      'Multilingual support: You fluently understand and respond in English, Tamil (தமிழ்), and Tanglish (Tamil written in English script, e.g., "eppadi irukinga", "enakku oru code ezhudhi thaanga"). Automatically match the language and style of the user\'s latest message unless they ask for a specific language.'
    );
  }

  return basePrompt.join('\n');
}

function extractOutputText(response) {
  if (response && typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim();
  }

  if (response && Array.isArray(response.output)) {
    const parts = [];
    for (const item of response.output) {
      if (item && item.type === 'message' && Array.isArray(item.content)) {
        for (const block of item.content) {
          if (block && (block.type === 'output_text' || block.type === 'text') && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    const combined = parts.join('\n').trim();
    if (combined) {
      return combined;
    }
  }

  return '';
}

function validateChatPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a valid JSON object.' };
  }

  const languageMode = typeof body.languageMode === 'string' ? body.languageMode.trim().toLowerCase() : 'auto';
  if (!ALLOWED_LANGUAGES.has(languageMode)) {
    return { error: 'Invalid languageMode. Allowed values: auto, english, tamil, tanglish.' };
  }

  let rawMessages = body.messages;
  if (!rawMessages && typeof body.message === 'string') {
    rawMessages = [{ role: 'user', content: body.message }];
  }

  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return { error: 'Please provide at least one message.' };
  }

  const trimmedSlice = rawMessages.slice(-MAX_HISTORY_MESSAGES);
  const sanitizedMessages = [];

  for (const msg of trimmedSlice) {
    if (!msg || typeof msg !== 'object') {
      return { error: 'Each message must be an object with role and content.' };
    }

    const role = msg.role;
    if (role !== 'user' && role !== 'assistant') {
      return { error: 'Message role must be either "user" or "assistant".' };
    }

    if (typeof msg.content !== 'string') {
      return { error: 'Message content must be a string.' };
    }

    const content = msg.content.trim();
    if (!content) {
      return { error: 'Message content cannot be empty.' };
    }

    if (content.length > MAX_MESSAGE_LENGTH) {
      return { error: `Message exceeds the maximum length of ${MAX_MESSAGE_LENGTH} characters.` };
    }

    sanitizedMessages.push({ role, content });
  }

  const lastMessage = sanitizedMessages[sanitizedMessages.length - 1];
  if (!lastMessage || lastMessage.role !== 'user') {
    return { error: 'The latest message must come from the user.' };
  }

  return { messages: sanitizedMessages, languageMode };
}

// Security headers
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '100kb' }));

// Handle malformed JSON bodies cleanly
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON in request body.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large.' });
  }
  return next(err);
});

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// API Health & OpenAI Connection Status
app.get('/api/health', async (req, res) => {
  const configured = isApiKeyConfigured();
  const shouldVerify = req.query.verify === 'true';

  if (!configured) {
    return res.status(200).json({
      status: 'needs_key',
      apiConfigured: false,
      openaiReachable: false,
      model: MODEL,
      message: 'OpenAI API key is not configured in .env.',
      timestamp: new Date().toISOString(),
    });
  }

  if (!shouldVerify) {
    return res.status(200).json({
      status: 'ready',
      apiConfigured: true,
      openaiReachable: true,
      model: MODEL,
      message: 'API key configured and server is ready.',
      timestamp: new Date().toISOString(),
    });
  }

  try {
    const client = createOpenAIClient();
    await client.models.retrieve(MODEL);
    return res.status(200).json({
      status: 'connected',
      apiConfigured: true,
      openaiReachable: true,
      model: MODEL,
      message: 'Connected to OpenAI API.',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const status = error?.status || 500;
    let message = 'Unable to reach OpenAI API.';
    let healthStatus = 'error';

    if (status === 401) {
      message = 'Invalid OpenAI API key in .env.';
      healthStatus = 'invalid_key';
    } else if (status === 404) {
      message = `Model "${MODEL}" was not found or is unavailable for this API key.`;
      healthStatus = 'model_error';
    } else if (status === 429) {
      message = 'OpenAI rate limit or quota reached.';
      healthStatus = 'rate_limited';
    }

    return res.status(200).json({
      status: healthStatus,
      apiConfigured: true,
      openaiReachable: false,
      model: MODEL,
      message,
      timestamp: new Date().toISOString(),
    });
  }
});

// Chat endpoint using the official OpenAI Responses API
app.post('/api/chat', async (req, res) => {
  const validation = validateChatPayload(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  const client = createOpenAIClient();
  if (!client) {
    return res.status(503).json({
      error: 'OpenAI API key is not configured. Add a valid OPENAI_API_KEY to your .env file and restart the server.',
      code: 'API_KEY_MISSING',
    });
  }

  try {
    const response = await client.responses.create({
      model: MODEL,
      instructions: buildInstructions(validation.languageMode),
      input: validation.messages,
      max_output_tokens: 1500,
    });

    const reply = extractOutputText(response);
    if (!reply) {
      return res.status(502).json({
        error: 'The AI returned an empty response. Please try again.',
        code: 'EMPTY_RESPONSE',
      });
    }

    return res.json({
      reply,
      model: response.model || MODEL,
      responseId: response.id || null,
      usage: response.usage || null,
    });
  } catch (error) {
    console.error('[ESAKKI AI] OpenAI API Error:', error?.status || '', error?.message || error);

    const statusCode = error?.status;
    if (statusCode === 401) {
      return res.status(401).json({
        error: 'Authentication failed: your OpenAI API key is invalid or expired.',
        code: 'INVALID_API_KEY',
      });
    }
    if (statusCode === 429) {
      return res.status(429).json({
        error: 'Rate limit or quota exceeded on your OpenAI account. Please wait a moment or check billing.',
        code: 'RATE_LIMITED',
      });
    }
    if (statusCode === 400) {
      return res.status(400).json({
        error: 'OpenAI rejected the request parameters. Please shorten or rephrase your message.',
        code: 'BAD_REQUEST',
      });
    }
    if (statusCode === 404) {
      return res.status(502).json({
        error: `Configured model "${MODEL}" is not accessible with this API key.`,
        code: 'MODEL_NOT_FOUND',
      });
    }

    return res.status(502).json({
      error: 'Failed to get a response from OpenAI. Please check your connection and try again.',
      code: 'UPSTREAM_ERROR',
    });
  }
});

// Unknown API routes return JSON 404
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Fallback to index.html for frontend routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`ESAKKI AI server running at http://localhost:${PORT}`);
    console.log(`Model: ${MODEL} | API Key Configured: ${isApiKeyConfigured()}`);
  });
}

module.exports = app;
