import { Injectable } from '@nestjs/common';
import { join } from 'path';
import { promises as fs } from 'fs';

// Initialize variable to store script data, since top-level await triggers linting errors
let scriptData = null;

const readScriptFile = async () => {
  scriptData = await fs.readFile(
    join(__dirname, '../../../src/scripts/scripts/pricingWidget.ts'),
  );
  return scriptData;
};

readScriptFile();

@Injectable()
export class ScriptsService {
  async getPricing() {
    return scriptData;
  }
}
