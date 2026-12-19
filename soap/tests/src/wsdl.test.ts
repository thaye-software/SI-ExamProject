import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { create } from 'xmlbuilder2';

import { buildWsdl } from '../../src/wsdl.js';

const TNS = 'http://guldbergteknik.example/purchase-order/v1';
const originalSoapPort = process.env.SOAP_PORT;

afterEach(() => {
    if (originalSoapPort === undefined) {
        delete process.env.SOAP_PORT;
        return;
    }

    process.env.SOAP_PORT = originalSoapPort;
});

test('The generated WSDL is SOAP 1.2 document/literal with the purchase-order namespace', () => {
    const document = parseWsdl(buildWsdl());
    const definitions = requiredElement(document, 'wsdl:definitions');
    const schema = requiredElement(document, 'xsd:schema');
    const binding = requiredElement(document, 'soap12:binding');

    assert.equal(definitions.getAttribute('targetNamespace'), TNS);
    assert.equal(definitions.getAttribute('xmlns:tns'), TNS);
    assert.equal(schema.getAttribute('elementFormDefault'), 'qualified');
    assert.equal(binding.getAttribute('style'), 'document');
    assert.equal(binding.getAttribute('transport'), 'http://schemas.xmlsoap.org/soap/http');
});

test('The schema declares the purchase-order types, faults, and request and response elements', () => {
    const document = parseWsdl(buildWsdl());

    assert.equal(firstDescendant(complexType(document, 'PurchaseOrder'), 'xsd:extension').getAttribute('base'), 'tns:PurchaseOrderFields');
    assert.equal(
        firstDescendant(complexType(document, 'PurchaseOrderLine'), 'xsd:extension').getAttribute('base'),
        'tns:PurchaseOrderLineFields',
    );

    const listItem = requiredChild(complexType(document, 'PurchaseOrderList'), 'purchaseOrder');
    assert.equal(listItem.getAttribute('minOccurs'), '0');
    assert.equal(listItem.getAttribute('maxOccurs'), 'unbounded');

    assert.ok(complexType(document, 'EntityId'));
    assert.ok(complexType(document, 'Acknowledgement'));
    assert.ok(complexType(document, 'Empty'));
    assert.equal(requiredChild(complexType(document, 'Acknowledgement'), 'success').getAttribute('type'), 'xsd:boolean');
    assert.equal(requiredChild(complexType(document, 'Acknowledgement'), 'message').getAttribute('type'), 'xsd:string');

    for (const fault of ['NotFoundFault', 'ValidationFault', 'ConflictFault']) {
        const faultElement = namedElement(document, 'xsd:element', fault);
        assert.equal(requiredChild(faultElement, 'message').getAttribute('type'), 'xsd:string');
        const part = firstDescendant(namedElement(document, 'wsdl:message', `${fault}Message`), 'wsdl:part');
        assert.equal(part.getAttribute('name'), 'detail');
        assert.equal(part.getAttribute('element'), `tns:${fault}`);
    }

    const binding = namedElement(document, 'wsdl:binding', 'PurchaseOrderBinding');
    for (const operation of [
        'CreatePurchaseOrder',
        'GetPurchaseOrderById',
        'ListPurchaseOrders',
        'UpdatePurchaseOrder',
        'DeletePurchaseOrder',
        'CreatePurchaseOrderLine',
        'GetPurchaseOrderLineById',
        'UpdatePurchaseOrderLine',
        'DeletePurchaseOrderLine',
    ]) {
        assert.ok(namedElement(document, 'xsd:element', `${operation}Request`));
        assert.ok(namedElement(document, 'xsd:element', `${operation}Response`));
        assert.equal(
            firstDescendant(namedElement(document, 'wsdl:message', `${operation}RequestMessage`), 'wsdl:part').getAttribute('name'),
            'parameters',
        );
        assert.equal(firstDescendant(namedChild(binding, 'wsdl:operation', operation), 'soap12:operation').getAttribute('soapAction'), `${TNS}/${operation}`);
    }
});

test('Each operation declares only the faults it can raise', () => {
    const document = parseWsdl(buildWsdl());

    assert.deepEqual(portFaults(document, 'CreatePurchaseOrder'), ['ValidationFault']);
    assert.deepEqual(portFaults(document, 'GetPurchaseOrderById'), ['ValidationFault', 'NotFoundFault']);
    assert.deepEqual(portFaults(document, 'ListPurchaseOrders'), []);
    assert.deepEqual(portFaults(document, 'UpdatePurchaseOrder'), ['ValidationFault', 'NotFoundFault']);
    assert.deepEqual(portFaults(document, 'DeletePurchaseOrder'), ['ValidationFault', 'NotFoundFault', 'ConflictFault']);
    assert.deepEqual(portFaults(document, 'CreatePurchaseOrderLine'), ['ValidationFault']);
    assert.deepEqual(portFaults(document, 'GetPurchaseOrderLineById'), ['ValidationFault', 'NotFoundFault']);
    assert.deepEqual(portFaults(document, 'UpdatePurchaseOrderLine'), ['ValidationFault', 'NotFoundFault']);
    assert.deepEqual(portFaults(document, 'DeletePurchaseOrderLine'), ['ValidationFault', 'NotFoundFault']);
});

test('Integer fields, string limits, and the service address match the contract', () => {
    const document = parseWsdl(buildWsdl());

    assert.equal(requiredChild(complexType(document, 'PurchaseOrder'), 'id').getAttribute('type'), 'xsd:int');
    assert.equal(requiredChild(complexType(document, 'PurchaseOrderLine'), 'id').getAttribute('type'), 'xsd:int');
    assert.equal(requiredChild(complexType(document, 'EntityId'), 'id').getAttribute('type'), 'xsd:int');
    assert.equal(requiredChild(complexType(document, 'PurchaseOrderLineFields'), 'purchaseOrderId').getAttribute('type'), 'xsd:int');

    const quantity = requiredChild(complexType(document, 'PurchaseOrderLineFields'), 'quantity');
    assert.equal(firstDescendant(quantity, 'xsd:restriction').getAttribute('base'), 'xsd:int');
    assert.equal(firstDescendant(quantity, 'xsd:minInclusive').getAttribute('value'), '1');
    assert.equal(firstDescendant(quantity, 'xsd:maxInclusive').getAttribute('value'), '9999');

    assert.equal(maxLength(document, 'PurchaseOrderFields', 'buyerOrderNumber'), '30');
    assert.equal(maxLength(document, 'PurchaseOrderFields', 'shipToSite'), '20');
    assert.equal(maxLength(document, 'PurchaseOrderFields', 'deliveryNote'), '200');
    assert.equal(requiredChild(complexType(document, 'PurchaseOrderFields'), 'deliveryNote').getAttribute('minOccurs'), '0');
    assert.equal(maxLength(document, 'PurchaseOrderLineFields', 'articleNumber'), '32');

    assert.equal(requiredElement(document, 'soap12:address').getAttribute('location'), 'http://localhost:8000/soap');
    assert.equal(requiredElement(document, 'wsdl:service').getAttribute('name'), 'PurchaseOrderService');
    assert.equal(requiredElement(document, 'wsdl:port').getAttribute('name'), 'PurchaseOrderPort');
});

test('SOAP_PORT=8010 puts that port in the service address', () => {
    process.env.SOAP_PORT = '8010';
    const document = parseWsdl(buildWsdl());

    assert.equal(requiredElement(document, 'soap12:address').getAttribute('location'), 'http://localhost:8010/soap');
});

function parseWsdl(xml: string): Document {
    return create(xml).node as unknown as Document;
}

function requiredElement(document: Document, tagName: string): Element {
    const element = document.getElementsByTagName(tagName)[0];
    assert.ok(element, `missing ${tagName}`);
    return element;
}

function namedElement(document: Document, tagName: string, name: string): Element {
    const element = [...document.getElementsByTagName(tagName)].find((candidate) => candidate.getAttribute('name') === name);
    assert.ok(element, `missing ${tagName} ${name}`);
    return element;
}

function namedChild(parent: Element, tagName: string, name: string): Element {
    const element = [...parent.getElementsByTagName(tagName)].find((candidate) => candidate.getAttribute('name') === name);
    assert.ok(element, `missing ${tagName} ${name}`);
    return element;
}

function complexType(document: Document, name: string): Element {
    return namedElement(document, 'xsd:complexType', name);
}

function requiredChild(parent: Element, name: string): Element {
    const element = [...parent.getElementsByTagName('xsd:element')].find((candidate) => candidate.getAttribute('name') === name);
    assert.ok(element, `missing element ${name}`);
    return element;
}

function firstDescendant(parent: Element, tagName: string): Element {
    const element = parent.getElementsByTagName(tagName)[0];
    assert.ok(element, `missing ${tagName}`);
    return element;
}

function portFaults(document: Document, operationName: string): string[] {
    const operation = namedChild(requiredElement(document, 'wsdl:portType'), 'wsdl:operation', operationName);
    return [...operation.getElementsByTagName('wsdl:fault')].map((fault) => fault.getAttribute('name') ?? '');
}

function maxLength(document: Document, typeName: string, fieldName: string): string | null {
    return firstDescendant(requiredChild(complexType(document, typeName), fieldName), 'xsd:maxLength').getAttribute('value');
}
