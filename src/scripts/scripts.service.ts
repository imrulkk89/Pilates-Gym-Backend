import { Injectable } from '@nestjs/common';
import { join } from 'path';
import { promises as fs } from 'fs';

/* // Initialize variable to store script data, since top-level await triggers linting errors
let scriptData = null;

const readScriptFile = async () => {
  // We use the .js file, since after TypeScript is compiled, we need the JavaScript file
  scriptData = await fs.readFile(join(__dirname, './scripts/pricingWidget.js'));
  return scriptData;
};

readScriptFile(); */

@Injectable()
export class ScriptsService {
  private scriptData: string | null = null;

  async loadScript() {
    // Check if the script has already been loaded
    if(!this.scriptData){
      // We use the .js file since after TypeScript is compiled, we need the JavaScript file
      this.scriptData = await fs.readFile(join(__dirname, './scripts/pricingWidget.js'), 'utf-8');
    }
    return this.scriptData;
  }

  async getPricing() {
    // Load the script if it's not already loaded
    await this.loadScript();
    return this.scriptData;
  }
}
