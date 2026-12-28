export type FaultName = 'NotFoundFault' | 'ValidationFault' | 'ConflictFault';

export type SoapFault = {
    Fault: {
        statusCode: 400;
        Code: { Value: 'soap:Sender' };
        Reason: { Text: string };
        Detail: Record<string, { 'tns:message': string }>;
    };
};

const REASONS: Record<FaultName, string> = {
    NotFoundFault: 'The requested resource was not found',
    ValidationFault: 'The request contains an invalid value',
    ConflictFault: 'The request conflicts with existing data',
};

export function fault(name: FaultName, message: string): SoapFault {
    return {
        Fault: {
            statusCode: 400,
            Code: { Value: 'soap:Sender' },
            Reason: { Text: REASONS[name] },
            Detail: { [`tns:${name}`]: { 'tns:message': message } },
        },
    };
}
