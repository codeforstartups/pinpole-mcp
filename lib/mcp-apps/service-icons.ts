/**
 * Maps Pinpole serviceType ids to AWS icon keys served by `/api/awsicon/*`.
 * Mirrors cloud-labs `AWS_SVG_ICON_BY_SERVICE_ID` overrides; other ids fall through
 * to the API's case-insensitive resolver.
 */
const AWS_ICON_OVERRIDES: Record<string, string> = {
  "api-gateway": "api-gateway",
  bedrock: "Bedrock",
  "bedrock-knowledge-base": "Bedrock",
  "agentcore-runtime": "Bedrock",
  "agentcore-gateway": "Bedrock",
  "agentcore-memory": "Bedrock",
  "agentcore-identity": "Bedrock",
  "agentcore-observability": "Bedrock",
  "agentcore-policy": "Bedrock",
  cloudfront: "cloud-front",
  lambda: "lambda",
  s3: "s3",
  sns: "sns",
  sqs: "sqs",
  kinesis: "kinesis-stream",
  "kinesis-data-streams": "kinesis-stream",
  "data-firehose": "kinesis-firehose",
  "kinesis-data-analytics": "kinesis-data-analytics",
  "managed-service-for-apache-flink": "Managed-Service-for-Apache-Flink",
  "kinesis-video-streams": "kinesis-video-stream",
  qldb: "QLDB",
  deequ: "Glue",
  adot: "Distro-for-OpenTelemetry",
  "bedrock-guardrails": "Bedrock",
  glue: "Glue",
  "opensearch-service": "OpenSearch-Service",
  "opensearch-serverless": "OpenSearch-Service",
  "managed-workflows-for-apache-airflow": "Managed-Workflows-for-Apache-Airflow",
  app2container: "Application-Migration-Service",
  "integrated-private-wireless-on-aws": "Private-5G",
  partyrock: "Bedrock",
  "user-notifications": "Simple-Notification-Service",
  dynamodb: "DynamoDB",
  ec2: "EC2",
  ecs: "Elastic-Container-Service",
  ecr: "Elastic-Container-Registry",
  eks: "Elastic-Kubernetes-Service",
  rds: "RDS",
  aurora: "Aurora",
  elasticache: "ElastiCache",
  route53: "Route-53",
  "route-53": "Route-53",
  cloudwatch: "CloudWatch",
  eventbridge: "EventBridge",
  stepfunctions: "Step-Functions",
  cognito: "Cognito",
  iam: "Identity-and-Access-Management",
  vpc: "vpc",
  waf: "WAF",
  glacier: "Simple-Storage-Service-Glacier",
  ses: "Simple-Email-Service",
  mediaconvert: "Elemental-MediaConvert",
};

export function awsIconKey(serviceType?: string): string | undefined {
  if (!serviceType) return undefined;
  return AWS_ICON_OVERRIDES[serviceType] ?? serviceType;
}

export function iconUrl(iconBaseUrl: string, serviceType?: string): string | undefined {
  const key = awsIconKey(serviceType);
  if (!key) return undefined;
  const base = iconBaseUrl.replace(/\/+$/, "");
  return `${base}/${encodeURIComponent(key)}`;
}
