import type { LanguageProvider } from './provider.js';
import { extname } from '../util/paths.js';

/**
 * Routes files to the provider that owns their extension. Structural providers are
 * cheap, so they are registered eagerly; heavy *semantic* initialization (e.g.
 * spinning up a TS Program or an external LSP) stays lazy inside each provider.
 */
export class LanguageRegistry {
  private readonly byExt = new Map<string, LanguageProvider>();
  private readonly providers: LanguageProvider[] = [];

  register(provider: LanguageProvider): this {
    this.providers.push(provider);
    for (const ext of provider.extensions) {
      this.byExt.set(ext.toLowerCase(), provider);
    }
    return this;
  }

  providerForFile(filePath: string): LanguageProvider | undefined {
    return this.byExt.get(extname(filePath));
  }

  /** Extensions that some provider can handle (used by the scanner to keep files). */
  knownExtensions(): string[] {
    return [...this.byExt.keys()];
  }

  all(): readonly LanguageProvider[] {
    return this.providers;
  }
}
