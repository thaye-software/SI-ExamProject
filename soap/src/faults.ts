export type Reply = { status: number; contentType: string; body: string };

const reasons = {
    NotFoundFault: 'The requested resource was not found',
    ValidationFault: 'The request contains an invalid value',
    ConflictFault: 'The request conflicts with existing data',
};

// A fault that an operation declares in the WSDL. Throw it, and node-soap sends it as XML.
export function fault(name: keyof typeof reasons, message: string) {
    return {
        Fault: {
            statusCode: 400,
            Code: { Value: 'soap:Sender' },
            Reason: { Text: reasons[name] },
            Detail: { [`tns:${name}`]: { 'tns:message': message } },
        },
    };
}

// A fault for a request that never reached an operation, so it has a reason but no detail.
export function senderFault(status: number, reason: string): Reply {
    return {
        status,
        contentType: 'application/soap+xml; charset=utf-8',
        body:
            '<?xml version="1.0" encoding="utf-8"?>' +
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><soap:Fault>' +
            '<soap:Code><soap:Value>soap:Sender</soap:Value></soap:Code>' +
            `<soap:Reason><soap:Text xml:lang="en">${reason}</soap:Text></soap:Reason>` +
            '</soap:Fault></soap:Body></soap:Envelope>',
    };
}
