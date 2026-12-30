import axios from 'axios';

export const hosted = {
  openai: {
    name: 'OpenAI', url: 'https://api.openai.com/v1',
    key: 'OPENAI_API_KEY', model: 'gpt-4o-mini'
  },
  groq: {
    name: 'Groq', url: 'https://api.groq.com/openai/v1',
    key: 'GROQ_API_KEY', model: 'llama-3.3-70b-versatile'
  },
  deftrouter: {
    name: 'Deftrouter', url: 'https://api.deftrouter.com/v1',
    key: 'DEFTROUTER_API_KEY', model: 'gpt-6.3-astra'
  }
};

export type HostedProvider = keyof typeof hosted;

export function isHosted(provider: unknown): provider is HostedProvider {
  return typeof provider === 'string' && Object.hasOwn(hosted, provider);
}

export interface AIProvider {
  chat(system: string, user: string, json?: boolean): Promise<string>;
}

export function hostedChat(provider: HostedProvider, model: string): AIProvider {
  const { name, url, key } = hosted[provider];
  return {
    async chat(system, user, json) {
      const token = process.env[key]?.trim();
      if (!token) throw new Error(`Set ${key} to use ${name}.`);
      if (!model) throw new Error(`Run pv config to choose a ${name} model.`);

      const payload = {
        model,
        messages: [
          { role: 'system', content: json ? system + '\nReturn only valid JSON.' : system },
          { role: 'user', content: user }
        ],
        stream: false
      };

      try {
        const res = await axios.post(url + '/chat/completions', payload, {
          headers: { Authorization: 'Bearer ' + token },
          maxRedirects: 0,
          timeout: 120000
        });
        const text = res.data?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) return text;
      } catch (err) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        throw new Error(`${name} request failed${status ? ' (HTTP ' + status + ')' : ''}.`);
      }
      throw new Error(`${name} returned an empty response.`);
    }
  };
}
