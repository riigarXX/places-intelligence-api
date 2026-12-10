import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

// Debe ejecutarse antes de crear cualquier esquema que use `.openapi()`.
extendZodWithOpenApi(z);

export { z };
