import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_PATH = path.join(REPO_ROOT, 'postman', 'SI-ExamProject.postman_collection.json');
const requireFromPostman = createRequire(path.join(REPO_ROOT, 'postman', 'package.json'));
const { parse } = requireFromPostman('yaml') as { parse: (source: string) => unknown };

const SOURCES = [
    {
        folder: 'GraphQL',
        collectionDir: path.join(REPO_ROOT, 'graphql', 'postman', 'collections', 'Festival Planner GraphQL API'),
        environmentPath: path.join(REPO_ROOT, 'graphql', 'postman', 'environments', 'Local.environment.yaml'),
    },
    {
        folder: 'gRPC',
        collectionDir: path.join(REPO_ROOT, 'grpc', 'postman', 'collections', 'Food Delivery gRPC API'),
        environmentPath: path.join(REPO_ROOT, 'grpc', 'postman', 'environments', 'Local.environment.yaml'),
    },
    {
        folder: 'SOAP',
        collectionDir: path.join(REPO_ROOT, 'soap', 'postman', 'collections', 'guldbergTeknikPurchaseOrders'),
        environmentPath: path.join(REPO_ROOT, 'soap', 'postman', 'environments', 'local.environment.yaml'),
    },
] as const;

type YamlMap = Record<string, unknown>;

type PostmanEvent = {
    listen: 'prerequest' | 'test';
    script: {
        type: 'text/javascript';
        exec: string[];
    };
};

type PostmanAuth = {
    type: string;
    bearer?: Array<{ key: string; value: string; type: string }>;
};

type PostmanItem = {
    name: string;
    description?: string;
    event?: PostmanEvent[];
    item?: PostmanItem[];
    request?: Record<string, unknown>;
    auth?: PostmanAuth;
    methodPath?: string;
    message?: { content: string };
    metadata?: Array<{ key: string; value: string }>;
};

function asMap(value: unknown, filePath: string): YamlMap {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`${filePath} is not a YAML mapping`);
    }

    return value as YamlMap;
}

function asString(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number {
    return typeof value === 'number' ? value : Number.POSITIVE_INFINITY;
}

function readYaml(filePath: string): YamlMap {
    return asMap(parse(readFileSync(filePath, 'utf8')), filePath);
}

function scriptEvents(scripts: unknown): PostmanEvent[] {
    if (!Array.isArray(scripts)) {
        return [];
    }

    const events: PostmanEvent[] = [];

    for (const script of scripts) {
        if (!script || typeof script !== 'object') {
            continue;
        }

        const entry = script as YamlMap;
        const type = asString(entry.type) ?? '';
        const code = asString(entry.code) ?? '';
        const listen = type.includes('before') ? 'prerequest' : 'test';

        events.push({
            listen,
            script: {
                type: 'text/javascript',
                exec: code.split('\n'),
            },
        });
    }

    return events;
}

function toAuth(auth: unknown): PostmanAuth | undefined {
    if (!auth || typeof auth !== 'object') {
        return undefined;
    }

    const entry = auth as YamlMap;
    const type = asString(entry.type);
    if (!type) {
        return undefined;
    }

    if (type !== 'bearer') {
        return { type };
    }

    const credentials = Array.isArray(entry.credentials) ? entry.credentials : [];
    const token = credentials.find((credential) => {
        return credential && typeof credential === 'object' && (credential as YamlMap).key === 'token';
    }) as YamlMap | undefined;

    return {
        type: 'bearer',
        bearer: [
            {
                key: 'token',
                value: asString(token?.value) ?? '{{token}}',
                type: 'string',
            },
        ],
    };
}

function headerList(headers: unknown): Array<{ key: string; value: string }> {
    if (!Array.isArray(headers)) {
        return [];
    }

    return headers.flatMap((header) => {
        if (!header || typeof header !== 'object') {
            return [];
        }

        const entry = header as YamlMap;
        const key = asString(entry.key);
        const value = asString(entry.value);
        if (!key || value === undefined) {
            return [];
        }

        return [{ key, value }];
    });
}

function convertHttpRequest(doc: YamlMap): PostmanItem {
    const body = doc.body && typeof doc.body === 'object' ? (doc.body as YamlMap) : undefined;
    const request: Record<string, unknown> = {
        method: asString(doc.method) ?? 'GET',
        header: headerList(doc.headers),
        url: asString(doc.url) ?? '',
    };

    if (body) {
        request.body = {
            mode: 'raw',
            raw: asString(body.content) ?? '',
            options: {
                raw: {
                    language: asString(body.type) === 'xml' ? 'xml' : 'text',
                },
            },
        };
    }

    const description = asString(doc.description);
    if (description) {
        request.description = description;
    }

    return {
        name: asString(doc.name) ?? 'HTTP request',
        description,
        event: scriptEvents(doc.scripts),
        request,
    };
}

function convertGraphqlRequest(doc: YamlMap): PostmanItem {
    const request: Record<string, unknown> = {
        method: 'POST',
        header: headerList(doc.headers),
        url: asString(doc.url) ?? '',
        body: {
            mode: 'graphql',
            graphql: {
                query: asString(doc.query) ?? '',
                variables: asString(doc.variables) ?? '',
            },
        },
    };

    const auth = toAuth(doc.auth);
    if (auth) {
        request.auth = auth;
    }

    const description = asString(doc.description);
    if (description) {
        request.description = description;
    }

    return {
        name: asString(doc.name) ?? 'GraphQL request',
        description,
        event: scriptEvents(doc.scripts),
        request,
    };
}

function convertGrpcRequest(doc: YamlMap): PostmanItem {
    const message = doc.message && typeof doc.message === 'object' ? (doc.message as YamlMap) : undefined;
    const content = asString(message?.content) ?? '';
    const metadata = headerList(doc.metadata);
    const methodPath = asString(doc.methodPath) ?? '';
    const description = asString(doc.description);

    return {
        name: asString(doc.name) ?? 'gRPC request',
        description,
        event: scriptEvents(doc.scripts),
        methodPath,
        message: { content },
        metadata,
        request: {
            method: 'POST',
            header: metadata,
            url: asString(doc.url) ?? '',
            body: {
                mode: 'raw',
                raw: content,
                options: {
                    raw: {
                        language: 'json',
                    },
                },
            },
            description,
        },
    };
}

function convertRequest(filePath: string): PostmanItem {
    const doc = readYaml(filePath);
    const kind = asString(doc.$kind);

    if (kind === 'http-request') {
        return convertHttpRequest(doc);
    }

    if (kind === 'graphql-request') {
        return convertGraphqlRequest(doc);
    }

    if (kind === 'grpc-request') {
        return convertGrpcRequest(doc);
    }

    throw new Error(`${filePath} has unsupported $kind ${kind ?? '(missing)'}`);
}

function listEntries(dir: string): Array<{ name: string; order: number; item: PostmanItem }> {
    const entries: Array<{ name: string; order: number; item: PostmanItem }> = [];

    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const entryPath = path.join(dir, entry.name);

        if (entry.isDirectory() && entry.name !== '.resources') {
            const definition = readYaml(path.join(entryPath, '.resources', 'definition.yaml'));
            entries.push({
                name: asString(definition.name) ?? entry.name,
                order: asNumber(definition.order),
                item: convertFolder(entryPath, definition),
            });
            continue;
        }

        if (entry.isFile() && entry.name.endsWith('.request.yaml')) {
            const doc = readYaml(entryPath);
            entries.push({
                name: asString(doc.name) ?? entry.name,
                order: asNumber(doc.order),
                item: convertRequest(entryPath),
            });
        }
    }

    return entries.sort((left, right) => left.order - right.order || left.name.localeCompare(right.name));
}

function convertFolder(dir: string, definition: YamlMap): PostmanItem {
    const folder: PostmanItem = {
        name: asString(definition.name) ?? path.basename(dir),
        item: listEntries(dir).map((entry) => entry.item),
    };

    const description = asString(definition.description);
    if (description) {
        folder.description = description;
    }

    const events = scriptEvents(definition.scripts);
    if (events.length > 0) {
        folder.event = events;
    }

    const auth = toAuth(definition.auth);
    if (auth) {
        folder.auth = auth;
    }

    return folder;
}

function convertCollection(collectionDir: string, folderName: string): PostmanItem {
    const definition = readYaml(path.join(collectionDir, '.resources', 'definition.yaml'));
    const folder = convertFolder(collectionDir, definition);
    folder.name = folderName;
    return folder;
}

function namedValues(entries: unknown, filePath: string): Array<{ key: string; value: string }> {
    if (entries === undefined) {
        return [];
    }

    if (!Array.isArray(entries)) {
        throw new Error(`${filePath} has a variables list that is not an array`);
    }

    return entries.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') {
            return [];
        }

        const item = entry as YamlMap;
        const key = asString(item.key);
        if (!key) {
            return [];
        }

        return [{ key, value: asString(item.value) ?? '' }];
    });
}

function collectionVariables(): Array<{ key: string; value: string }> {
    const variables: Array<{ key: string; value: string }> = [];
    const seen = new Set<string>();

    for (const source of SOURCES) {
        const environment = readYaml(source.environmentPath);
        const definitionPath = path.join(source.collectionDir, '.resources', 'definition.yaml');
        const definition = readYaml(definitionPath);
        const fromSource = [
            ...namedValues(environment.values, source.environmentPath),
            ...namedValues(definition.variables, definitionPath),
        ];

        for (const variable of fromSource) {
            if (seen.has(variable.key)) {
                continue;
            }

            seen.add(variable.key);
            variables.push(variable);
        }
    }

    return variables;
}

export function buildCollection(): Record<string, unknown> {
    return {
        info: {
            name: 'SI-ExamProject',
            description:
                'GraphQL, gRPC, and SOAP tests in one collection. Start the server for a folder before running that folder. npm run test:postman in graphql/, grpc/, and soap/ still runs that project\'s YAML collection.',
            schema: SCHEMA,
        },
        item: SOURCES.map((source) => convertCollection(source.collectionDir, source.folder)),
        variable: collectionVariables(),
    };
}

export function writeCollection(outputPath = OUTPUT_PATH): string {
    mkdirSync(path.dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(buildCollection(), null, 2)}\n`, 'utf8');
    return outputPath;
}

function isExecutedDirectly(): boolean {
    const entry = process.argv[1];
    if (!entry) {
        return false;
    }

    return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
    const outputPath = writeCollection();
    console.log(`Wrote ${outputPath}`);
}
