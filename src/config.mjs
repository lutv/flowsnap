import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const GLOBAL_CONFIG_DIR = path.join(os.homedir(), '.flowsnap');
const GLOBAL_CONFIG_FILE = path.join(GLOBAL_CONFIG_DIR, 'config.json');

export class ConfigManager {
  constructor(localConfigPath = null, globalConfigFile = null) {
    this.localConfigPath = localConfigPath || path.resolve(process.cwd(), 'flowsnap.json');
    this.globalConfigFile = globalConfigFile || GLOBAL_CONFIG_FILE;
    this.globalConfigDir = path.dirname(this.globalConfigFile);
    this.ensureDirs();
    this.config = this.loadConfig();
  }

  ensureDirs() {
    fs.mkdirSync(this.globalConfigDir, { recursive: true });
    fs.mkdirSync(path.join(this.globalConfigDir, 'sessions'), { recursive: true });
  }

  loadConfig() {
    let base = {
      defaultProfile: 'default',
      profiles: {
        default: {
          url: 'https://demo.odoo.com',
          outDir: './recordings/default',
          stateFile: path.join(this.globalConfigDir, 'sessions', 'default.json'),
          autoResult: true,
          postWaitMs: 800,
          ai: {
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            apiKey: process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || '',
            endpoint: 'http://localhost:11434'
          },
          markdown: {
            title: 'SOP & Panduan Alur Kerja',
            includeResult: true,
            format: 'detailed'
          },
          redaction: {
            enabled: true,
            blurRadius: 10
          }
        }
      }
    };

    if (fs.existsSync(this.globalConfigFile)) {
      try {
        const loaded = JSON.parse(fs.readFileSync(this.globalConfigFile, 'utf-8'));
        base = { ...base, ...loaded, profiles: { ...base.profiles, ...(loaded.profiles || {}) } };
      } catch (err) {
        console.warn('Gagal membaca config global:', err.message);
      }
    }

    if (fs.existsSync(this.localConfigPath)) {
      try {
        const local = JSON.parse(fs.readFileSync(this.localConfigPath, 'utf-8'));
        base = { ...base, ...local, profiles: { ...base.profiles, ...(local.profiles || {}) } };
      } catch (err) {
        console.warn('Gagal membaca flowsnap.json:', err.message);
      }
    }

    return base;
  }

  saveGlobal() {
    fs.mkdirSync(path.dirname(this.globalConfigFile), { recursive: true });
    fs.writeFileSync(this.globalConfigFile, JSON.stringify(this.config, null, 2), 'utf-8');
  }

  getProfile(name = null) {
    const pName = name || this.config.defaultProfile || 'default';
    const defaultProfileConfig = {
      url: 'https://example.com',
      outDir: `./recordings/${pName}`,
      stateFile: path.join(this.globalConfigDir, 'sessions', `${pName}.json`),
      autoResult: true,
      postWaitMs: 800,
      ai: { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '', endpoint: 'http://localhost:11434' },
      markdown: { title: `Panduan Alur (${pName})`, includeResult: true, format: 'detailed' },
      redaction: { enabled: true, blurRadius: 10 }
    };

    if (!this.config.profiles[pName]) {
      this.config.profiles[pName] = defaultProfileConfig;
      this.saveGlobal();
    }

    const prof = {
      ...defaultProfileConfig,
      ...this.config.profiles[pName],
      markdown: {
        ...defaultProfileConfig.markdown,
        ...(this.config.profiles[pName]?.markdown || {})
      },
      ai: {
        ...defaultProfileConfig.ai,
        ...(this.config.profiles[pName]?.ai || {})
      },
      redaction: {
        ...defaultProfileConfig.redaction,
        ...(this.config.profiles[pName]?.redaction || {})
      }
    };

    if (prof.stateFile) {
      fs.mkdirSync(path.dirname(prof.stateFile), { recursive: true });
    }
    return { name: pName, ...prof };
  }

  setProfile(name, data) {
    const existing = this.config.profiles[name] || {};
    this.config.profiles[name] = {
      ...existing,
      ...data,
      ai: data.ai ? { ...(existing.ai || {}), ...data.ai } : existing.ai,
      markdown: data.markdown ? { ...(existing.markdown || {}), ...data.markdown } : existing.markdown,
      redaction: data.redaction ? { ...(existing.redaction || {}), ...data.redaction } : existing.redaction
    };
    this.saveGlobal();
    return this.getProfile(name);
  }

  setDefaultProfile(name) {
    if (!this.config.profiles[name]) {
      throw new Error(`Profil "${name}" tidak ditemukan`);
    }
    this.config.defaultProfile = name;
    this.saveGlobal();
    return name;
  }

  deleteProfile(name) {
    if (name === 'default') {
      throw new Error('Profil default tidak dapat dihapus');
    }
    if (!this.config.profiles[name]) {
      return false;
    }
    delete this.config.profiles[name];
    if (this.config.defaultProfile === name) {
      this.config.defaultProfile = 'default';
    }
    this.saveGlobal();
    return true;
  }

  listProfiles() {
    return Object.keys(this.config.profiles).map((name) => ({
      name,
      url: this.config.profiles[name].url,
      outDir: this.config.profiles[name].outDir,
      autoResult: this.config.profiles[name].autoResult !== false,
      isDefault: name === (this.config.defaultProfile || 'default')
    }));
  }

  getAISettings(profileName = null) {
    const prof = this.getProfile(profileName);
    const key = prof.ai?.apiKey || '';
    const masked = key.length > 8
      ? `${key.slice(0, 4)}••••${key.slice(-4)}`
      : (key.length > 0 ? '••••••••' : '');

    return {
      provider: prof.ai?.provider || 'gemini',
      model: prof.ai?.model || 'gemini-2.5-flash',
      endpoint: prof.ai?.endpoint || 'http://localhost:11434',
      hasApiKey: key.length > 0,
      apiKeyMasked: masked
    };
  }

  updateAISettings(patch = {}, profileName = null) {
    const prof = this.getProfile(profileName);
    const nextAi = { ...prof.ai };

    if (patch.provider) nextAi.provider = String(patch.provider);
    if (patch.model) nextAi.model = String(patch.model);
    if (patch.endpoint) nextAi.endpoint = String(patch.endpoint);
    if (patch.clearApiKey === true) {
      nextAi.apiKey = '';
    } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim().length > 0) {
      nextAi.apiKey = patch.apiKey.trim();
    }

    this.setProfile(prof.name, { ai: nextAi });
    return this.getAISettings(prof.name);
  }
}
