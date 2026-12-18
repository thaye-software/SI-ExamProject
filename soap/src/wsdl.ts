import 'dotenv/config';

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { create } from 'xmlbuilder2';

const TNS = 'http://guldbergteknik.example/purchase-order/v1';
const FAULTS = ['NotFoundFault', 'ValidationFault', 'ConflictFault'] as const;

export const OPERATIONS = [
    { name: 'CreatePurchaseOrder', request: 'PurchaseOrderFields', response: 'EntityId', faults: ['ValidationFault'] },
    { name: 'GetPurchaseOrderById', request: 'EntityId', response: 'PurchaseOrder', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'ListPurchaseOrders', request: 'Empty', response: 'PurchaseOrderList', faults: [] },
    { name: 'UpdatePurchaseOrder', request: 'PurchaseOrder', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'DeletePurchaseOrder', request: 'EntityId', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault', 'ConflictFault'] },
    { name: 'CreatePurchaseOrderLine', request: 'PurchaseOrderLineFields', response: 'EntityId', faults: ['ValidationFault'] },
    { name: 'GetPurchaseOrderLineById', request: 'EntityId', response: 'PurchaseOrderLine', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'UpdatePurchaseOrderLine', request: 'PurchaseOrderLine', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'DeletePurchaseOrderLine', request: 'EntityId', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault'] },
] as const;

export function buildWsdl(port = Number(process.env.SOAP_PORT ?? 8000)): string {
    const definitions = create({ version: '1.0', encoding: 'UTF-8' }).ele('wsdl:definitions', {
        name: 'PurchaseOrderService',
        targetNamespace: TNS,
        'xmlns:wsdl': 'http://schemas.xmlsoap.org/wsdl/',
        'xmlns:soap12': 'http://schemas.xmlsoap.org/wsdl/soap12/',
        'xmlns:xsd': 'http://www.w3.org/2001/XMLSchema',
        'xmlns:tns': TNS,
    });

    const schema = definitions.ele('wsdl:types').ele('xsd:schema', {
        targetNamespace: TNS,
        elementFormDefault: 'qualified',
    });

    const purchaseOrderFields = schema.ele('xsd:complexType', { name: 'PurchaseOrderFields' }).ele('xsd:sequence');
    addStringElement(purchaseOrderFields, 'buyerOrderNumber', 30);
    addStringElement(purchaseOrderFields, 'shipToSite', 20);
    addStringElement(purchaseOrderFields, 'deliveryNote', 200, true);

    schema
        .ele('xsd:complexType', { name: 'PurchaseOrder' })
        .ele('xsd:complexContent')
        .ele('xsd:extension', { base: 'tns:PurchaseOrderFields' })
        .ele('xsd:sequence')
        .ele('xsd:element', { name: 'id', type: 'xsd:int' });

    const purchaseOrderLineFields = schema.ele('xsd:complexType', { name: 'PurchaseOrderLineFields' }).ele('xsd:sequence');
    purchaseOrderLineFields.ele('xsd:element', { name: 'purchaseOrderId', type: 'xsd:int' });
    addStringElement(purchaseOrderLineFields, 'articleNumber', 32);
    purchaseOrderLineFields
        .ele('xsd:element', { name: 'quantity' })
        .ele('xsd:simpleType')
        .ele('xsd:restriction', { base: 'xsd:int' })
        .ele('xsd:minInclusive', { value: '1' })
        .up()
        .ele('xsd:maxInclusive', { value: '9999' });

    schema
        .ele('xsd:complexType', { name: 'PurchaseOrderLine' })
        .ele('xsd:complexContent')
        .ele('xsd:extension', { base: 'tns:PurchaseOrderLineFields' })
        .ele('xsd:sequence')
        .ele('xsd:element', { name: 'id', type: 'xsd:int' });

    schema
        .ele('xsd:complexType', { name: 'PurchaseOrderList' })
        .ele('xsd:sequence')
        .ele('xsd:element', {
            name: 'purchaseOrder',
            type: 'tns:PurchaseOrder',
            minOccurs: '0',
            maxOccurs: 'unbounded',
        });

    schema.ele('xsd:complexType', { name: 'EntityId' }).ele('xsd:sequence').ele('xsd:element', { name: 'id', type: 'xsd:int' });

    const acknowledgement = schema.ele('xsd:complexType', { name: 'Acknowledgement' }).ele('xsd:sequence');
    acknowledgement.ele('xsd:element', { name: 'success', type: 'xsd:boolean' });
    acknowledgement.ele('xsd:element', { name: 'message', type: 'xsd:string' });

    schema.ele('xsd:complexType', { name: 'Empty' }).ele('xsd:sequence');

    for (const fault of FAULTS) {
        schema
            .ele('xsd:element', { name: fault })
            .ele('xsd:complexType')
            .ele('xsd:sequence')
            .ele('xsd:element', { name: 'message', type: 'xsd:string' });
    }

    for (const operation of OPERATIONS) {
        schema.ele('xsd:element', { name: `${operation.name}Request`, type: `tns:${operation.request}` });
        schema.ele('xsd:element', { name: `${operation.name}Response`, type: `tns:${operation.response}` });
    }

    for (const operation of OPERATIONS) {
        definitions
            .ele('wsdl:message', { name: `${operation.name}RequestMessage` })
            .ele('wsdl:part', { name: 'parameters', element: `tns:${operation.name}Request` });
        definitions
            .ele('wsdl:message', { name: `${operation.name}ResponseMessage` })
            .ele('wsdl:part', { name: 'parameters', element: `tns:${operation.name}Response` });
    }

    for (const fault of FAULTS) {
        definitions.ele('wsdl:message', { name: `${fault}Message` }).ele('wsdl:part', { name: 'detail', element: `tns:${fault}` });
    }

    const portType = definitions.ele('wsdl:portType', { name: 'PurchaseOrderPortType' });
    for (const operation of OPERATIONS) {
        const portTypeOperation = portType.ele('wsdl:operation', { name: operation.name });
        portTypeOperation.ele('wsdl:input', { message: `tns:${operation.name}RequestMessage` });
        portTypeOperation.ele('wsdl:output', { message: `tns:${operation.name}ResponseMessage` });

        for (const fault of operation.faults) {
            portTypeOperation.ele('wsdl:fault', { name: fault, message: `tns:${fault}Message` });
        }
    }

    const binding = definitions.ele('wsdl:binding', { name: 'PurchaseOrderBinding', type: 'tns:PurchaseOrderPortType' });
    binding.ele('soap12:binding', { style: 'document', transport: 'http://schemas.xmlsoap.org/soap/http' });

    for (const operation of OPERATIONS) {
        const bindingOperation = binding.ele('wsdl:operation', { name: operation.name });
        bindingOperation.ele('soap12:operation', { soapAction: `${TNS}/${operation.name}` });
        bindingOperation.ele('wsdl:input').ele('soap12:body', { use: 'literal' });
        bindingOperation.ele('wsdl:output').ele('soap12:body', { use: 'literal' });

        for (const fault of operation.faults) {
            bindingOperation.ele('wsdl:fault', { name: fault }).ele('soap12:fault', { name: fault, use: 'literal' });
        }
    }

    definitions
        .ele('wsdl:service', { name: 'PurchaseOrderService' })
        .ele('wsdl:port', { name: 'PurchaseOrderPort', binding: 'tns:PurchaseOrderBinding' })
        .ele('soap12:address', { location: `http://localhost:${port}/soap` });

    return definitions.end({ prettyPrint: true });
}

function addStringElement(
    sequence: ReturnType<ReturnType<typeof create>['ele']>,
    name: string,
    maxLength: number,
    optional = false,
): void {
    const element = sequence.ele('xsd:element', optional ? { name, minOccurs: '0' } : { name });
    element.ele('xsd:simpleType').ele('xsd:restriction', { base: 'xsd:string' }).ele('xsd:maxLength', { value: String(maxLength) });
}

function isExecutedDirectly(): boolean {
    const entry = process.argv[1];
    if (!entry) {
        return false;
    }

    return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
    const outputFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'guldbergteknik.wsdl');
    writeFileSync(outputFile, buildWsdl());
    console.log(`Wrote ${outputFile}`);
}
