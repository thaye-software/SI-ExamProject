import { createRequire } from 'node:module';

import type { PackageDefinition } from '@grpc/proto-loader';

const require = createRequire(import.meta.url);
const { FileDescriptorProto } = require('protobufjs/ext/descriptor') as {
    FileDescriptorProto: {
        decode(bytes: Uint8Array): FileDescriptor;
        encode(message: FileDescriptor): { finish(): Uint8Array };
    };
};

type FileDescriptor = {
    name?: string | null;
    package?: string | null;
    dependency?: string[] | null;
    messageType?: MessageDescriptor[] | null;
    enumType?: Array<{ name?: string | null }> | null;
    service?: Array<{
        method?: Array<{ inputType?: string | null; outputType?: string | null }> | null;
    }> | null;
};

type MessageDescriptor = {
    name?: string | null;
    field?: Array<{ typeName?: string | null }> | null;
    nestedType?: MessageDescriptor[] | null;
};

// proto-loader includes imported files, but it leaves FileDescriptorProto.dependency empty.
// grpcurl and Postman follow that list, so without it they cannot resolve google.protobuf.Timestamp.
export function withReflectionDependencies(protos: PackageDefinition): PackageDefinition {
    const files = new Map<string, FileDescriptor>();

    for (const value of Object.values(protos)) {
        const bins = fileDescriptorProtos(value);
        if (!bins) {
            continue;
        }
        for (const bin of bins) {
            const file = FileDescriptorProto.decode(bin);
            if (file.name && !files.has(file.name)) {
                files.set(file.name, file);
            }
        }
    }

    const definedByFile = new Map<string, Set<string>>();
    for (const [name, file] of files) {
        definedByFile.set(name, definedTypeNames(file));
    }

    for (const file of files.values()) {
        if (file.dependency && file.dependency.length > 0) {
            continue;
        }
        const referenced = referencedTypeNames(file);
        const dependencies: string[] = [];
        for (const [name, defined] of definedByFile) {
            if (name === file.name) {
                continue;
            }
            if ([...referenced].some((typeName) => refersToDefinedType(typeName, defined, file.package))) {
                dependencies.push(name);
            }
        }
        file.dependency = dependencies;
    }

    const encoded = new Map<string, Uint8Array>();
    for (const [name, file] of files) {
        encoded.set(name, FileDescriptorProto.encode(file).finish());
    }

    for (const value of Object.values(protos)) {
        const bins = fileDescriptorProtos(value);
        if (!bins) {
            continue;
        }
        for (let index = 0; index < bins.length; index++) {
            const file = FileDescriptorProto.decode(bins[index]);
            if (file.name && encoded.has(file.name)) {
                bins[index] = encoded.get(file.name)!;
            }
        }
    }
    return protos;
}

function fileDescriptorProtos(value: PackageDefinition[string]): Uint8Array[] | undefined {
    if (!value || typeof value !== 'object' || !('fileDescriptorProtos' in value)) {
        return undefined;
    }
    const bins = (value as { fileDescriptorProtos?: Uint8Array[] }).fileDescriptorProtos;
    return Array.isArray(bins) ? bins : undefined;
}

function definedTypeNames(file: FileDescriptor): Set<string> {
    const prefix = file.package ? `.${file.package}` : '';
    const names = new Set<string>();
    for (const message of file.messageType ?? []) {
        collectDefinedMessages(message, prefix, names);
    }
    for (const enumeration of file.enumType ?? []) {
        if (enumeration.name) {
            names.add(`${prefix}.${enumeration.name}`);
        }
    }
    return names;
}

function collectDefinedMessages(message: MessageDescriptor, prefix: string, names: Set<string>): void {
    if (!message.name) {
        return;
    }
    const fqn = `${prefix}.${message.name}`;
    names.add(fqn);
    for (const nested of message.nestedType ?? []) {
        collectDefinedMessages(nested, fqn, names);
    }
}

function referencedTypeNames(file: FileDescriptor): Set<string> {
    const names = new Set<string>();
    for (const message of file.messageType ?? []) {
        collectReferencedMessages(message, names);
    }
    for (const service of file.service ?? []) {
        for (const method of service.method ?? []) {
            if (method.inputType) {
                names.add(method.inputType);
            }
            if (method.outputType) {
                names.add(method.outputType);
            }
        }
    }
    return names;
}

function collectReferencedMessages(message: MessageDescriptor, names: Set<string>): void {
    for (const field of message.field ?? []) {
        if (field.typeName) {
            names.add(field.typeName);
        }
    }
    for (const nested of message.nestedType ?? []) {
        collectReferencedMessages(nested, names);
    }
}

// proto-loader writes type names without a leading dot, and sometimes without the package.
function refersToDefinedType(typeName: string, defined: Set<string>, packageName?: string | null): boolean {
    const bare = typeName.replace(/^\./, '');
    for (const candidate of defined) {
        const definedBare = candidate.replace(/^\./, '');
        if (definedBare === bare || definedBare.endsWith(`.${bare}`)) {
            return true;
        }
        if (packageName && definedBare === `${packageName}.${bare}`) {
            return true;
        }
    }
    return false;
}
