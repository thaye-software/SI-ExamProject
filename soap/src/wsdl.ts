// Creates guldbergteknik.wsdl with xmlbuilder2. Run it with: npm run generate:wsdl
// ele() adds an XML element inside the one it is called on, with the attributes it is given.
import 'dotenv/config';

import { writeFileSync } from 'node:fs';

import { create } from 'xmlbuilder2';

const TNS = 'http://guldbergteknik.example/purchase-order/v1';
const FAULTS = ['NotFoundFault', 'ValidationFault', 'ConflictFault'];
const port = process.env.SOAP_PORT ?? 8000;

// What each operation takes, returns and can fail with. The types are defined in part 1.
const OPERATIONS = [
    { name: 'CreatePurchaseOrder', request: 'PurchaseOrderFields', response: 'EntityId', faults: ['ValidationFault'] },
    { name: 'GetPurchaseOrderById', request: 'EntityId', response: 'PurchaseOrder', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'ListPurchaseOrders', request: 'Empty', response: 'PurchaseOrderList', faults: [] },
    { name: 'UpdatePurchaseOrder', request: 'PurchaseOrder', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'DeletePurchaseOrder', request: 'EntityId', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault', 'ConflictFault'] },
    { name: 'CreatePurchaseOrderLine', request: 'PurchaseOrderLineFields', response: 'EntityId', faults: ['ValidationFault'] },
    { name: 'GetPurchaseOrderLineById', request: 'EntityId', response: 'PurchaseOrderLine', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'UpdatePurchaseOrderLine', request: 'PurchaseOrderLine', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault'] },
    { name: 'DeletePurchaseOrderLine', request: 'EntityId', response: 'Acknowledgement', faults: ['ValidationFault', 'NotFoundFault'] },
];

// The root element, with the namespaces the rest of the file uses.
const definitions = create({ version: '1.0', encoding: 'UTF-8' }).ele('wsdl:definitions', {
    name: 'PurchaseOrderService',
    targetNamespace: TNS,
    'xmlns:wsdl': 'http://schemas.xmlsoap.org/wsdl/',
    'xmlns:soap12': 'http://schemas.xmlsoap.org/wsdl/soap12/',
    'xmlns:xsd': 'http://www.w3.org/2001/XMLSchema',
    'xmlns:tns': TNS,
});

// ---- 1. types: the data in every request, reply and fault, as an XML schema (XSD) ----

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

// The elements sent in the SOAP body: one per fault, and a request and a response per operation.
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

// ---- 2. messages: what can be sent, each pointing at an element from part 1 ----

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

// ---- 3. portType: the interface, which is the operations with their input, output and fault messages ----

const portType = definitions.ele('wsdl:portType', { name: 'PurchaseOrderPortType' });
for (const operation of OPERATIONS) {
    const portTypeOperation = portType.ele('wsdl:operation', { name: operation.name });
    portTypeOperation.ele('wsdl:input', { message: `tns:${operation.name}RequestMessage` });
    portTypeOperation.ele('wsdl:output', { message: `tns:${operation.name}ResponseMessage` });

    for (const fault of operation.faults) {
        portTypeOperation.ele('wsdl:fault', { name: fault, message: `tns:${fault}Message` });
    }
}

// ---- 4. binding: how the operations are sent, which is SOAP 1.2 over HTTP in document/literal style ----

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

// ---- 5. service: the address where the API can be called ----

definitions
    .ele('wsdl:service', { name: 'PurchaseOrderService' })
    .ele('wsdl:port', { name: 'PurchaseOrderPort', binding: 'tns:PurchaseOrderBinding' })
    .ele('soap12:address', { location: `http://localhost:${port}/soap` });

writeFileSync(new URL('guldbergteknik.wsdl', import.meta.url), definitions.end({ prettyPrint: true }));
console.log(`Wrote src/guldbergteknik.wsdl with ${OPERATIONS.length} operations`);

// Adds a text field with a maximum length.
function addStringElement(
    sequence: ReturnType<ReturnType<typeof create>['ele']>,
    name: string,
    maxLength: number,
    optional = false,
): void {
    const element = sequence.ele('xsd:element', optional ? { name, minOccurs: '0' } : { name });
    element.ele('xsd:simpleType').ele('xsd:restriction', { base: 'xsd:string' }).ele('xsd:maxLength', { value: String(maxLength) });
}
