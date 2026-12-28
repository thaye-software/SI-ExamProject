import type { IncomingMessage, ServerResponse } from 'node:http';
import { createGunzip } from 'node:zlib';

import { WSDL } from 'soap';

const MAX_BODY_BYTES = 20 * 1024 * 1024;

export function parseWsdl(xml: string): Promise<WSDL> {
    return new Promise((resolve, reject) => {
        const wsdl = new WSDL(xml, '', {});
        wsdl.onReady((error) => (error ? reject(error) : resolve(wsdl)));
    });
}

export async function readBody(req: IncomingMessage): Promise<string | undefined> {
    const source = req.headers['content-encoding'] === 'gzip' ? req.pipe(createGunzip()) : req;
    const chunks: Buffer[] = [];
    let size = 0;

    for await (const chunk of source) {
        size += chunk.length;
        if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    }

    return size > MAX_BODY_BYTES ? undefined : Buffer.concat(chunks).toString('utf8');
}

export function findRequestProblem(xml: string, wsdl: WSDL): string | undefined {
    if (xml.trim() === '') return 'The request body is empty';

    const unknownOperation = 'The SOAP Body does not contain an operation from the WSDL';
    try {
        const body = wsdl.xmlToObject(xml)?.Body;
        const element = Object.keys(body ?? {}).find((key) => key !== 'attributes');
        return element && requestElements(wsdl).has(element) ? undefined : unknownOperation;
    } catch (error) {
        const reason = (error as { Fault?: { faultstring?: string } }).Fault?.faultstring;
        return reason === 'Invalid XML' ? 'The request body is not well-formed XML' : unknownOperation;
    }
}

export function sendSenderFault(res: ServerResponse, status: number, reason: string): void {
    res.writeHead(status, { 'Content-Type': 'application/soap+xml; charset=utf-8' });
    res.end(
        '<?xml version="1.0" encoding="utf-8"?>' +
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><soap:Fault>' +
            '<soap:Code><soap:Value>soap:Sender</soap:Value></soap:Code>' +
            `<soap:Reason><soap:Text xml:lang="en">${reason}</soap:Text></soap:Reason>` +
            '</soap:Fault></soap:Body></soap:Envelope>',
    );
}

function requestElements(wsdl: WSDL): Set<string> {
    const ports = Object.values(wsdl.definitions.services).flatMap((service) => Object.values(service.ports));
    return new Set(ports.flatMap((port) => Object.keys(port.binding.topElements ?? {})));
}
