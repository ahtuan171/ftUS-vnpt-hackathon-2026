// Original file: ../proto/ai_worker.proto

import type * as grpc from '@grpc/grpc-js'
import type { MethodDefinition } from '@grpc/proto-loader'
import type { ClusterRequirementsRequest as _bidscale_aiworker_v1_ClusterRequirementsRequest, ClusterRequirementsRequest__Output as _bidscale_aiworker_v1_ClusterRequirementsRequest__Output } from '../../../bidscale/aiworker/v1/ClusterRequirementsRequest.ts';
import type { ClusterRequirementsResponse as _bidscale_aiworker_v1_ClusterRequirementsResponse, ClusterRequirementsResponse__Output as _bidscale_aiworker_v1_ClusterRequirementsResponse__Output } from '../../../bidscale/aiworker/v1/ClusterRequirementsResponse.ts';
import type { ExtractRequirementsRequest as _bidscale_aiworker_v1_ExtractRequirementsRequest, ExtractRequirementsRequest__Output as _bidscale_aiworker_v1_ExtractRequirementsRequest__Output } from '../../../bidscale/aiworker/v1/ExtractRequirementsRequest.ts';
import type { ExtractRequirementsResponse as _bidscale_aiworker_v1_ExtractRequirementsResponse, ExtractRequirementsResponse__Output as _bidscale_aiworker_v1_ExtractRequirementsResponse__Output } from '../../../bidscale/aiworker/v1/ExtractRequirementsResponse.ts';
import type { MatchCapabilitiesRequest as _bidscale_aiworker_v1_MatchCapabilitiesRequest, MatchCapabilitiesRequest__Output as _bidscale_aiworker_v1_MatchCapabilitiesRequest__Output } from '../../../bidscale/aiworker/v1/MatchCapabilitiesRequest.ts';
import type { MatchCapabilitiesResponse as _bidscale_aiworker_v1_MatchCapabilitiesResponse, MatchCapabilitiesResponse__Output as _bidscale_aiworker_v1_MatchCapabilitiesResponse__Output } from '../../../bidscale/aiworker/v1/MatchCapabilitiesResponse.ts';
import type { OptimizePortfolioRequest as _bidscale_aiworker_v1_OptimizePortfolioRequest, OptimizePortfolioRequest__Output as _bidscale_aiworker_v1_OptimizePortfolioRequest__Output } from '../../../bidscale/aiworker/v1/OptimizePortfolioRequest.ts';
import type { OptimizePortfolioResponse as _bidscale_aiworker_v1_OptimizePortfolioResponse, OptimizePortfolioResponse__Output as _bidscale_aiworker_v1_OptimizePortfolioResponse__Output } from '../../../bidscale/aiworker/v1/OptimizePortfolioResponse.ts';

export interface AIWorkerServiceClient extends grpc.Client {
  ClusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  ClusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  ClusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  ClusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  clusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  clusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  clusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  clusterRequirements(argument: _bidscale_aiworker_v1_ClusterRequirementsRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_ClusterRequirementsResponse__Output>): grpc.ClientUnaryCall;
  
  ExtractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  ExtractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  ExtractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  ExtractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  extractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  extractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  extractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  extractRequirements(argument: _bidscale_aiworker_v1_ExtractRequirementsRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_ExtractRequirementsResponse__Output>): grpc.ClientUnaryCall;
  
  MatchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  MatchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  MatchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  MatchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  matchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  matchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  matchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  matchCapabilities(argument: _bidscale_aiworker_v1_MatchCapabilitiesRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>): grpc.ClientUnaryCall;
  
  OptimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  OptimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  OptimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  OptimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  optimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  optimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, metadata: grpc.Metadata, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  optimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, options: grpc.CallOptions, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  optimizePortfolio(argument: _bidscale_aiworker_v1_OptimizePortfolioRequest, callback: grpc.requestCallback<_bidscale_aiworker_v1_OptimizePortfolioResponse__Output>): grpc.ClientUnaryCall;
  
}

export interface AIWorkerServiceHandlers extends grpc.UntypedServiceImplementation {
  ClusterRequirements: grpc.handleUnaryCall<_bidscale_aiworker_v1_ClusterRequirementsRequest__Output, _bidscale_aiworker_v1_ClusterRequirementsResponse>;
  
  ExtractRequirements: grpc.handleUnaryCall<_bidscale_aiworker_v1_ExtractRequirementsRequest__Output, _bidscale_aiworker_v1_ExtractRequirementsResponse>;
  
  MatchCapabilities: grpc.handleUnaryCall<_bidscale_aiworker_v1_MatchCapabilitiesRequest__Output, _bidscale_aiworker_v1_MatchCapabilitiesResponse>;
  
  OptimizePortfolio: grpc.handleUnaryCall<_bidscale_aiworker_v1_OptimizePortfolioRequest__Output, _bidscale_aiworker_v1_OptimizePortfolioResponse>;
  
}

export interface AIWorkerServiceDefinition extends grpc.ServiceDefinition {
  ClusterRequirements: MethodDefinition<_bidscale_aiworker_v1_ClusterRequirementsRequest, _bidscale_aiworker_v1_ClusterRequirementsResponse, _bidscale_aiworker_v1_ClusterRequirementsRequest__Output, _bidscale_aiworker_v1_ClusterRequirementsResponse__Output>
  ExtractRequirements: MethodDefinition<_bidscale_aiworker_v1_ExtractRequirementsRequest, _bidscale_aiworker_v1_ExtractRequirementsResponse, _bidscale_aiworker_v1_ExtractRequirementsRequest__Output, _bidscale_aiworker_v1_ExtractRequirementsResponse__Output>
  MatchCapabilities: MethodDefinition<_bidscale_aiworker_v1_MatchCapabilitiesRequest, _bidscale_aiworker_v1_MatchCapabilitiesResponse, _bidscale_aiworker_v1_MatchCapabilitiesRequest__Output, _bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>
  OptimizePortfolio: MethodDefinition<_bidscale_aiworker_v1_OptimizePortfolioRequest, _bidscale_aiworker_v1_OptimizePortfolioResponse, _bidscale_aiworker_v1_OptimizePortfolioRequest__Output, _bidscale_aiworker_v1_OptimizePortfolioResponse__Output>
}
