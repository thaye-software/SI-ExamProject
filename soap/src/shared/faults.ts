export type FaultName = 'NotFoundFault' | 'ValidationFault' | 'ConflictFault';

export type SoapFault = {
    Fault: {
        statusCode: 400;
        Code: { Value: 'soap:Sender' };
        Reason: { Text: string };
        Detail: Record<string, { 'tns:message': string }>;
    };
};

export function fault(name: FaultName, message: string): SoapFault {
    return {
        Fault: {
            statusCode: 400,
            Code: { Value: 'soap:Sender' },
            Reason: { Text: message },
            Detail: { [`tns:${name}`]: { 'tns:message': message } },
        },
    };
}
