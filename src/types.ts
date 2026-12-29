export type AttestationParams = {
  chainID: number;
  walletAddress: string;
  attestationTypeID: string;
  attestationParameters: any[];
  algorithmType?: string;
}

export type AttNetworkRequest = {
  url: string,
  header: string, // json string
  method: string,
  body: string
}
export type AttNetworkResponseResolve = {
  keyName: string,
  parseType: string, //json or html
  parsePath: string
}
export type Attestor = {
  attestorAddr: string,
  url: string
}
export type Attestation = {
  recipient: string,
  request: AttNetworkRequest,
  reponseResolve: AttNetworkResponseResolve[],
  data: string, // json string
  attConditions: string, // json string
  timestamp: number,
  additionParams: string,
  attestors: Attestor[],
  signatures: string[],
}
export type ErrorData = {
  code: string;
  title: string;
  desc: string;
}


export type StartAttestationReturn = {
  result: boolean;
  data?: Attestation;
  errorData?: ErrorData,
  reStartFlag?: boolean;
}

export type VerifyParamsReturn = {
  result: boolean;
  message: string;
}

export type InitAttestationReturn = {
  result: boolean;
  errorData?: ErrorData;
}

export type Env = 'development' | 'test' | 'production'

export type AttModeAlgorithmType = 'mpctls' | 'proxytls'
export type AttModeResultType = 'plain' | 'cipher'
export type AttMode = {
  algorithmType: AttModeAlgorithmType;
  resultType?: AttModeResultType;
}
export type GenerateRequestParamsOptions = {
  /** Attestation polling timeout in milliseconds. */
  timeout?: number;
  /** When true, extension closes the data source browser tab after successful proof (PC only). */
  closeDataSourceOnProofComplete?: boolean;
  additionParams?: string;
  attMode?: AttMode;
  attConditions?: AttConditions;
  backUrl?: string;
  computeMode?: ComputeMode;
  extendedParams?: string;
  noProxy?: boolean;
  allJsonResponseFlag?: 'true' | 'false';
}
export type BaseAttestationParams = {
  appId: string;
  attTemplateID: string;
  userAddress: string;
} & GenerateRequestParamsOptions
export type FullAttestationParams = BaseAttestationParams & {
  timestamp: number;
  requestid?: string;
}
export type SignedAttRequest = {
  attRequest: FullAttestationParams,
  appSignature: string
}

declare global {
  interface Window {
    primus?: any;
  }
}
export type ComparisonOp = '>' | '>=' | '=' | '!=' | '<' | '<=';
export type OpType = ComparisonOp | 'SHA256' | 'REVEAL_STRING';
export type AttSubCondition = {
  field: string,
  op: OpType,
  value?: string,
}
export type AttCondition = AttSubCondition[]
export type AttConditions =  AttCondition[]

export type InitOptions = {
  platform?: string,
  env?: Env,
  openAndroidApp?: boolean,
  /** Enable redacted diagnostic console logging (disabled by default). */
  debug?: boolean
}

export type ComputeMode = 'nonecomplete' | 'nonepartial' | 'normal';
