#!/usr/bin/env bun
/**
 * Idempotent AWS setup for the isolated agentvm workstation:
 *  1. Discovers exact Bedrock inference profile ARNs for ZDR models (Ergo, Amazon Nova 2 Lite, Claude Sonnet 4.6).
 *  2. Creates IAM user `agentvm-bedrock` with an inline policy scoped strictly to those 3 ZDR models.
 *  3. Mints (or rotates) a long-term Bedrock API key (`AWS_BEARER_TOKEN_BEDROCK`) for that IAM user.
 *  4. Creates a monthly AWS Budget (default $50) with an 80% email alert and an automatic
 *     `APPLY_IAM_POLICY` Deny action at 100%.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import os from "node:os";

interface Args {
  profile: string;
  region: string;
  userName: string;
  budgetUsd: number;
  alertEmail: string;
  envOut: string;
  credentialAgeDays: number;
  rotate: boolean;
  dryRun: boolean;
}

function usage(): string {
  return `usage: aws-setup.ts [options]

Options:
  --profile <name>         AWS CLI profile (default: personal)
  --region <region>        AWS Bedrock region (default: us-west-2)
  --user <name>            IAM user name (default: agentvm-bedrock)
  --budget-usd <amount>    Monthly Bedrock spend cap in USD (default: 50)
  --alert-email <email>    Email for 80% / 100% budget alerts (required unless --dry-run)
  --env-out <path>         Write AWS_REGION and AWS_BEARER_TOKEN_BEDROCK into this env file
                           (default: ~/.config/vm-driver/vm.env)
  --age-days <days>        Bedrock API key validity in days (default: 365; 0 = no expiry)
  --rotate                 Delete existing Bedrock API keys on the IAM user and mint a fresh one
  --dry-run                Print planned AWS changes without mutating anything
  -h, --help               Show this help`;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    profile: "personal",
    region: "us-west-2",
    userName: "agentvm-bedrock",
    budgetUsd: 50,
    alertEmail: "",
    envOut: path.join(os.homedir(), ".config", "vm-driver", "vm.env"),
    credentialAgeDays: 365,
    rotate: false,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (!v) throw new Error(`Missing value for ${a}\n\n${usage()}`);
      return v;
    };
    if (a === "-h" || a === "--help") {
      console.log(usage());
      process.exit(0);
    } else if (a === "--profile") args.profile = next();
    else if (a === "--region") args.region = next();
    else if (a === "--user") args.userName = next();
    else if (a === "--budget-usd") args.budgetUsd = Number(next());
    else if (a === "--alert-email") args.alertEmail = next();
    else if (a === "--env-out") args.envOut = next();
    else if (a === "--age-days") args.credentialAgeDays = Number(next());
    else if (a === "--rotate") args.rotate = true;
    else if (a === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown option: ${a}\n\n${usage()}`);
  }
  if (!Number.isFinite(args.budgetUsd) || args.budgetUsd <= 0) {
    throw new Error(`Invalid --budget-usd: ${args.budgetUsd}`);
  }
  if (!args.alertEmail && !args.dryRun) {
    throw new Error(`--alert-email is required for AWS Budget alerts.\n\n${usage()}`);
  }
  return args;
}

function aws(profile: string, cliArgs: string[], allowFail = false): { ok: boolean; stdout: string; stderr: string } {
  const proc = Bun.spawnSync(["aws", "--profile", profile, "--output", "json", ...cliArgs], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = proc.stdout.toString().trim();
  const stderr = proc.stderr.toString().trim();
  if (proc.exitCode !== 0 && !allowFail) {
    throw new Error(`aws ${cliArgs.join(" ")} failed (exit ${proc.exitCode}):\n${stderr || stdout}`);
  }
  return { ok: proc.exitCode === 0, stdout, stderr };
}

function mergeEnvFile(filePath: string, updates: Record<string, string>) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const existing = existsSync(filePath) ? readFileSync(filePath, "utf8").split(/\r?\n/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of existing) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
    if (m && m[1] in updates) {
      out.push(`${m[1]}=${updates[m[1]]}`);
      seen.add(m[1]);
    } else if (line !== "" || out.length > 0) {
      out.push(line);
    }
  }
  for (const [k, v] of Object.entries(updates)) {
    if (!seen.has(k)) out.push(`${k}=${v}`);
  }
  writeFileSync(filePath, out.join("\n").replace(/\n+$/, "") + "\n", { mode: 0o600 });
  chmodSync(filePath, 0o600);
}

interface ProfileSummary {
  inferenceProfileId: string;
  inferenceProfileArn: string;
  models?: Array<{ modelArn?: string }>;
}

function pickProfile(profiles: ProfileSummary[], patterns: RegExp[], label: string): ProfileSummary {
  for (const pat of patterns) {
    const match = profiles.find((p) => pat.test(p.inferenceProfileId));
    if (match) return match;
  }
  throw new Error(
    `Could not find Bedrock inference profile for ${label} in this region. Run:\n` +
      `  aws bedrock list-inference-profiles --region <region>`,
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const idRes = aws(args.profile, ["sts", "get-caller-identity"], true);
  if (!idRes.ok) {
    throw new Error(
      `AWS profile "${args.profile}" is not authenticated. Run:\n  aws login --profile ${args.profile}\n\nDetails: ${idRes.stderr}`,
    );
  }
  const identity = JSON.parse(idRes.stdout) as { Account: string; Arn: string };
  const accountId = identity.Account;
  console.log(`AWS account: ${accountId} (${identity.Arn})`);

  const profRes = aws(args.profile, ["bedrock", "list-inference-profiles", "--region", args.region]);
  const profJson = JSON.parse(profRes.stdout) as { inferenceProfileSummaries: ProfileSummary[] };
  const allProfiles = profJson.inferenceProfileSummaries ?? [];

  const ergo = pickProfile(allProfiles, [/^global\.amazon\.ergo-1\.0$/, /^us\.amazon\.ergo-1\.0$/, /ergo/i], "Amazon Ergo");
  const nova = pickProfile(
    allProfiles,
    [/^global\.amazon\.nova-2-lite-v1:0$/, /^us\.amazon\.nova-2-lite-v1:0$/],
    "Amazon Nova 2 Lite",
  );
  const sonnet = pickProfile(
    allProfiles,
    [/^global\.anthropic\.claude-sonnet-4-6$/, /^us\.anthropic\.claude-sonnet-4-6$/],
    "Claude Sonnet 4.6",
  );

  const selected = [ergo, nova, sonnet];
  const resourceArns = new Set<string>();
  for (const p of selected) {
    resourceArns.add(p.inferenceProfileArn);
    const bareModelId = p.inferenceProfileId.replace(/^(global|us|eu|ap)\./, "");
    resourceArns.add(`arn:aws:bedrock:*::foundation-model/${bareModelId}`);
    for (const m of p.models ?? []) {
      if (m.modelArn) {
        const suffix = m.modelArn.split(":foundation-model/")[1];
        if (suffix) resourceArns.add(`arn:aws:bedrock:*::foundation-model/${suffix}`);
      }
    }
  }

  console.log("Selected ZDR Bedrock inference profiles:");
  for (const p of selected) {
    console.log(`  - ${p.inferenceProfileId} (${p.inferenceProfileArn})`);
  }

  const allowPolicyDoc = {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "AllowBedrockApiKeyAuth",
        Effect: "Allow",
        Action: ["bedrock:CallWithBearerToken"],
        Resource: "*",
      },
      {
        Sid: "AllowAgentVMZDRModelsOnly",
        Effect: "Allow",
        Action: ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
        Resource: [...resourceArns].sort(),
      },
    ],
  };

  const denyPolicyName = "AgentVMBedrockSpendCapDeny";
  const denyPolicyArn = `arn:aws:iam::${accountId}:policy/${denyPolicyName}`;
  const denyPolicyDoc = {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "DenyBedrockWhenBudgetExceeded",
        Effect: "Deny",
        Action: ["bedrock:*"],
        Resource: "*",
      },
    ],
  };

  const budgetRoleName = "AWSBudgetsActionRole-AgentVM";
  const budgetRoleArn = `arn:aws:iam::${accountId}:role/${budgetRoleName}`;
  const budgetName = "AgentVM-Bedrock-Monthly-Cap";

  if (args.dryRun) {
    console.log("\n[dry-run] Would ensure IAM user:", args.userName);
    console.log("[dry-run] Inline allow policy:\n" + JSON.stringify(allowPolicyDoc, null, 2));
    console.log(`[dry-run] Would ensure Bedrock API key -> ${args.envOut}`);
    console.log(`[dry-run] Would ensure $${args.budgetUsd}/mo AWS Budget "${budgetName}" with 80% alert + 100% auto APPLY_IAM_POLICY (${denyPolicyArn})`);
    return;
  }

  // 1. IAM user + inline ZDR-only allow policy
  const userCheck = aws(args.profile, ["iam", "get-user", "--user-name", args.userName], true);
  if (!userCheck.ok) {
    aws(args.profile, ["iam", "create-user", "--user-name", args.userName]);
    console.log(`Created IAM user: ${args.userName}`);
  } else {
    console.log(`IAM user exists: ${args.userName}`);
  }

  aws(args.profile, [
    "iam",
    "put-user-policy",
    "--user-name",
    args.userName,
    "--policy-name",
    "AgentVMBedrockZDROnly",
    "--policy-document",
    JSON.stringify(allowPolicyDoc),
  ]);
  console.log("Updated scoped ZDR inline policy on IAM user.");

  // 2. Bedrock service-specific credential (API key)
  const listCreds = JSON.parse(
    aws(args.profile, [
      "iam",
      "list-service-specific-credentials",
      "--user-name",
      args.userName,
      "--service-name",
      "bedrock.amazonaws.com",
    ]).stdout,
  ) as { ServiceSpecificCredentials: Array<{ ServiceSpecificCredentialId: string; Status: string }> };

  const existingCreds = listCreds.ServiceSpecificCredentials ?? [];
  if (args.rotate && existingCreds.length > 0) {
    for (const c of existingCreds) {
      aws(args.profile, [
        "iam",
        "delete-service-specific-credential",
        "--user-name",
        args.userName,
        "--service-specific-credential-id",
        c.ServiceSpecificCredentialId,
      ]);
      console.log(`Deleted old Bedrock API key: ${c.ServiceSpecificCredentialId}`);
    }
  }

  const shouldCreateKey = args.rotate || existingCreds.length === 0;
  if (shouldCreateKey) {
    const createArgs = [
      "iam",
      "create-service-specific-credential",
      "--user-name",
      args.userName,
      "--service-name",
      "bedrock.amazonaws.com",
    ];
    if (args.credentialAgeDays > 0) {
      createArgs.push("--credential-age-days", String(args.credentialAgeDays));
    }
    const created = JSON.parse(aws(args.profile, createArgs).stdout) as {
      ServiceSpecificCredential: {
        ServiceSpecificCredentialId: string;
        ServiceCredentialSecret?: string;
        ServicePassword?: string;
      };
    };
    const secret =
      created.ServiceSpecificCredential.ServiceCredentialSecret ??
      created.ServiceSpecificCredential.ServicePassword;
    if (!secret) {
      throw new Error("AWS did not return a ServiceCredentialSecret for the Bedrock API key.");
    }
    mergeEnvFile(args.envOut, {
      AWS_REGION: args.region,
      AWS_BEARER_TOKEN_BEDROCK: secret,
      AGENTVM_MODEL_ERGO: ergo.inferenceProfileId,
      AGENTVM_MODEL_NOVA: nova.inferenceProfileId,
      AGENTVM_MODEL_SONNET: sonnet.inferenceProfileId,
    });
    console.log(`Minted Bedrock API key (${created.ServiceSpecificCredential.ServiceSpecificCredentialId}) and wrote ${args.envOut}`);
  } else {
    mergeEnvFile(args.envOut, {
      AWS_REGION: args.region,
      AGENTVM_MODEL_ERGO: ergo.inferenceProfileId,
      AGENTVM_MODEL_NOVA: nova.inferenceProfileId,
      AGENTVM_MODEL_SONNET: sonnet.inferenceProfileId,
    });
    console.log(`Reusing existing Bedrock API key (${existingCreds[0].ServiceSpecificCredentialId}); pass --rotate to replace it.`);
  }

  // 3. Managed Deny policy for $50 budget action
  const denyCheck = aws(args.profile, ["iam", "get-policy", "--policy-arn", denyPolicyArn], true);
  if (!denyCheck.ok) {
    aws(args.profile, [
      "iam",
      "create-policy",
      "--policy-name",
      denyPolicyName,
      "--policy-document",
      JSON.stringify(denyPolicyDoc),
      "--description",
      "Attached automatically by AWS Budgets when agentvm monthly Bedrock spend reaches cap",
    ]);
    console.log(`Created Deny policy: ${denyPolicyArn}`);
  } else {
    console.log(`Deny policy exists: ${denyPolicyArn}`);
  }

  // 4. IAM execution role for AWS Budgets Actions
  const roleCheck = aws(args.profile, ["iam", "get-role", "--role-name", budgetRoleName], true);
  if (!roleCheck.ok) {
    const trustPolicy = {
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { Service: "budgets.amazonaws.com" },
          Action: "sts:AssumeRole",
        },
      ],
    };
    aws(args.profile, [
      "iam",
      "create-role",
      "--role-name",
      budgetRoleName,
      "--assume-role-policy-document",
      JSON.stringify(trustPolicy),
    ]);
    console.log(`Created Budgets action role: ${budgetRoleArn}`);
  }

  const roleInlinePolicy = {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: ["iam:AttachUserPolicy", "iam:DetachUserPolicy"],
        Resource: `arn:aws:iam::${accountId}:user/${args.userName}`,
        Condition: {
          ArnEquals: { "iam:PolicyARN": denyPolicyArn },
        },
      },
    ],
  };
  aws(args.profile, [
    "iam",
    "put-role-policy",
    "--role-name",
    budgetRoleName,
    "--policy-name",
    "AttachAgentVMSpendCapDeny",
    "--policy-document",
    JSON.stringify(roleInlinePolicy),
  ]);

  // Brief wait on newly created IAM roles before passing to AWS Budgets
  if (!roleCheck.ok) {
    await Bun.sleep(8000);
  }

  // 5. AWS Monthly Cost Budget ($50 cap, 80% email alert, 100% email + auto APPLY_IAM_POLICY)
  const budgetObj = {
    BudgetName: budgetName,
    BudgetType: "COST",
    TimeUnit: "MONTHLY",
    BudgetLimit: {
      Amount: String(args.budgetUsd),
      Unit: "USD",
    },
    CostFilters: {
      Service: ["Amazon Bedrock"],
    },
    CostTypes: {
      IncludeTax: true,
      IncludeSubscription: true,
      UseBlended: false,
      IncludeRefund: false,
      IncludeCredit: false,
      IncludeUpfront: true,
      IncludeRecurring: true,
      IncludeOtherSubscription: true,
      IncludeSupport: true,
      IncludeDiscount: true,
      UseAmortized: false,
    },
  };

  const notifications = [
    {
      Notification: {
        NotificationType: "ACTUAL",
        ComparisonOperator: "GREATER_THAN",
        Threshold: 80,
        ThresholdType: "PERCENTAGE",
      },
      Subscribers: [{ SubscriptionType: "EMAIL", Address: args.alertEmail }],
    },
    {
      Notification: {
        NotificationType: "ACTUAL",
        ComparisonOperator: "GREATER_THAN",
        Threshold: 100,
        ThresholdType: "PERCENTAGE",
      },
      Subscribers: [{ SubscriptionType: "EMAIL", Address: args.alertEmail }],
    },
  ];

  const existingBudget = aws(
    args.profile,
    ["budgets", "describe-budget", "--account-id", accountId, "--budget-name", budgetName],
    true,
  );
  if (!existingBudget.ok) {
    aws(args.profile, [
      "budgets",
      "create-budget",
      "--account-id",
      accountId,
      "--budget",
      JSON.stringify(budgetObj),
      "--notifications-with-subscribers",
      JSON.stringify(notifications),
    ]);
    console.log(`Created $${args.budgetUsd}/mo AWS Budget: ${budgetName}`);
  } else {
    aws(args.profile, [
      "budgets",
      "update-budget",
      "--account-id",
      accountId,
      "--new-budget",
      JSON.stringify(budgetObj),
    ]);
    console.log(`Updated $${args.budgetUsd}/mo AWS Budget: ${budgetName}`);
  }

  const actionsRes = JSON.parse(
    aws(args.profile, [
      "budgets",
      "describe-budget-actions-for-budget",
      "--account-id",
      accountId,
      "--budget-name",
      budgetName,
    ]).stdout,
  ) as { Actions?: Array<{ ActionId: string; ActionType: string }> };

  const hasIamAction = (actionsRes.Actions ?? []).some((a) => a.ActionType === "APPLY_IAM_POLICY");
  if (!hasIamAction) {
    aws(args.profile, [
      "budgets",
      "create-budget-action",
      "--account-id",
      accountId,
      "--budget-name",
      budgetName,
      "--notification-type",
      "ACTUAL",
      "--action-type",
      "APPLY_IAM_POLICY",
      "--action-threshold",
      JSON.stringify({ ActionThresholdValue: 100, ActionThresholdType: "PERCENTAGE" }),
      "--definition",
      JSON.stringify({
        IamActionDefinition: {
          PolicyArn: denyPolicyArn,
          Users: [args.userName],
        },
      }),
      "--execution-role-arn",
      budgetRoleArn,
      "--approval-model",
      "AUTOMATIC",
      "--subscribers",
      JSON.stringify([{ SubscriptionType: "EMAIL", Address: args.alertEmail }]),
    ]);
    console.log(`Attached automatic APPLY_IAM_POLICY action at 100% ($${args.budgetUsd}/mo).`);
  } else {
    console.log("Automatic APPLY_IAM_POLICY action already configured on budget.");
  }

  console.log("\nDone! Summary of exact Bedrock model IDs:");
  console.log(`  Ergo:        ${ergo.inferenceProfileId}`);
  console.log(`  Nova 2 Lite: ${nova.inferenceProfileId}`);
  console.log(`  Sonnet 4.6:  ${sonnet.inferenceProfileId}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
