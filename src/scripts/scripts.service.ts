import { Injectable } from '@nestjs/common';
import { join } from 'path';
import { promises as fs } from 'fs';

// Initialize variable to store script data, since top-level await triggers linting errors
let scriptData = null;

const readScriptFile = async () => {
  // We use the .js file, since after TypeScript is compiled, we need the JavaScript file
  scriptData = await fs.readFile(join(__dirname, './scripts/pricingWidget.js'));
  return scriptData;
};

readScriptFile();

@Injectable()
export class ScriptsService {
  async getPricing() {
    return scriptData;
  }
}
