import * as fs from 'fs';
import * as path from 'path';

import { Flows as CoreFlows } from './core';

export * from './core';

/**
 * Node entry: the core engine plus `registerFolder`.
 * Browser code should import from '@codeinkit/flows/core' and use `registerModules`.
 */
export class Flows extends CoreFlows {
  /**
   * register all flows in a folder
   */
  public async registerFolder(folder: string) {
    await this._registerFolder(folder, folder);
  }

  private async _registerFolder(folder: string, originFolder: string) {
    const files = await fs.promises.readdir(folder);

    await Promise.all(files.map(async (file) => {
      const filePath = path.join(folder, file);
      const stats = await fs.promises.stat(filePath);

      if(stats.isDirectory()) {
        await this._registerFolder(filePath, originFolder);
      } else {
        const relativeFilePath = path.relative(originFolder, filePath);
        this.register(relativeFilePath.split('.')[0], await import(filePath).then(m => m.default));
      }
    }));
  }
}
