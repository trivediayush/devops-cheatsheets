# Jenkins Cheatsheet

<!-- <p align="center"><img src="https://cdn.simpleicons.org/jenkins" height="90"></p> -->


**Jenkins** is an open-source automation server enabling developers worldwide to reliably build, test, and deploy software. With thousands of plugins and native support for dynamic Kubernetes agents, Jenkins orchestrates complex enterprise CI/CD workflows at scale.

---

## **1. Modern Installation (Java 17/21 LTS)**

> [!IMPORTANT]
> Modern Jenkins requires **Java 17 or Java 21 LTS**. Support for Java 8 and Java 11 has been retired. Deprecated `apt-key add` has been replaced by the official `/etc/apt/keyrings` workflow.

### Running with Docker (Recommended)

```bash
docker run -d \
  --name jenkins \
  --restart=unless-stopped \
  -p 8080:8080 -p 50000:50000 \
  -v jenkins_home:/var/jenkins_home \
  jenkins/jenkins:lts-jdk17
```

### Ubuntu / Debian (Modern Keyring Method)

```bash
# Install Java 17 LTS
sudo apt update && sudo apt install -y fontconfig openjdk-17-jre curl

# Import official Jenkins GPG key into keyrings
sudo mkdir -p /etc/apt/keyrings
sudo curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key | sudo tee /etc/apt/keyrings/jenkins-keyring.asc > /dev/null

# Add Jenkins repository
echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" | sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null

# Install & start service
sudo apt update
sudo apt install -y jenkins
sudo systemctl enable --now jenkins
```

---

## **2. Declarative vs Scripted Pipeline Comparison**

| Feature | Declarative Pipeline (`pipeline { ... }`) | Scripted Pipeline (`node { ... }`) |
| --- | --- | --- |
| **Syntax** | Strict, structured, validated pre-execution | Groovy-based, dynamic, programmatic |
| **Learning Curve** | Gentle, standardized across teams | Steep, requires Groovy fluency |
| **Error Handling** | Built-in `post` blocks (`always`, `failure`) | Groovy `try-catch-finally` |
| **Recommendation** | **Industry Standard** for modern pipelines | Legacy or advanced conditional flows |

### Using the `script` Block Escape Hatch in Declarative

When complex procedural logic (loops, dynamic maps) is unavoidable, use the `script` block:

```groovy
stage('Dynamic Deployment') {
    steps {
        script {
            def servers = ['web-1', 'web-2', 'web-3']
            for (server in servers) {
                echo "Deploying to ${server}..."
                sh "./deploy.sh ${server}"
            }
        }
    }
}
```

---

## **3. Production Declarative Pipeline (`Jenkinsfile`)**

```groovy
pipeline {
    agent any

    options {
        timeout(time: 1, unit: 'HOURS')
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '30'))
        timestamps()
    }

    environment {
        APP_NAME    = 'order-service'
        DOCKER_REG  = 'ghcr.io/my-org'
        IMAGE_TAG   = "${env.BUILD_NUMBER}-${env.GIT_COMMIT.take(7)}"
    }

    parameters {
        choice(name: 'ENVIRONMENT', choices: ['staging', 'production'], description: 'Deploy target')
        booleanParam(name: 'RUN_INTEGRATION_TESTS', defaultValue: true, description: 'Execute integration suite?')
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build & Unit Test') {
            steps {
                sh 'npm ci'
                sh 'npm run test:ci'
            }
            post {
                always {
                    junit 'junit.xml'
                }
            }
        }

        stage('Parallel Quality Checks') {
            parallel {
                stage('Code Linter') {
                    steps {
                        sh 'npm run lint'
                    }
                }
                stage('Security Audit') {
                    steps {
                        sh 'npm audit --audit-level=high'
                    }
                }
            }
        }

        stage('Docker Build & Push') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker-registry-creds',
                                                  usernameVariable: 'REG_USER',
                                                  passwordVariable: 'REG_PASS')]) {
                    sh '''
                        echo "$REG_PASS" | docker login "$DOCKER_REG" -u "$REG_USER" --password-stdin
                        docker build -t "$DOCKER_REG/$APP_NAME:$IMAGE_TAG" .
                        docker push "$DOCKER_REG/$APP_NAME:$IMAGE_TAG"
                    '''
                }
            }
        }

        stage('Deploy to Production') {
            when {
                beforeAgent true
                branch 'main'
                expression { params.ENVIRONMENT == 'production' }
            }
            input {
                message 'Approve production deployment?'
                ok 'Deploy!'
            }
            steps {
                sh "./scripts/deploy.sh production ${DOCKER_REG}/${APP_NAME}:${IMAGE_TAG}"
            }
        }
    }

    post {
        always {
            cleanWs deleteDirs: true, notFailBuild: true
        }
        success {
            echo "Pipeline succeeded! Built image: ${IMAGE_TAG}"
        }
        failure {
            echo "Pipeline failed! Sending alert notification..."
        }
    }
}
```

---

## **4. Kubernetes Dynamic Pod Agents (with Daemonless Kaniko Builds)**

Build container images inside ephemeral Kubernetes agents without exposing `/var/run/docker.sock`:

```groovy
pipeline {
    agent {
        kubernetes {
            yaml '''
apiVersion: v1
kind: Pod
metadata:
  labels:
    jenkins-agent: kaniko-build
spec:
  containers:
  - name: node
    image: node:20-alpine
    command: ['cat']
    tty: true
  - name: kaniko
    image: gcr.io/kaniko-project/executor:debug
    command: ['cat']
    tty: true
    volumeMounts:
    - name: kaniko-secret
      mountPath: /kaniko/.docker
  volumes:
  - name: kaniko-secret
    secret:
      secretName: docker-registry-credentials
      items:
      - key: .dockerconfigjson
        path: config.json
'''
        }
    }

    stages {
        stage('Compile') {
            steps {
                container('node') {
                    sh 'npm ci && npm run build'
                }
            }
        }
        stage('Build & Push Container with Kaniko') {
            steps {
                container('kaniko') {
                    sh '/kaniko/executor --context=dir://. --destination=ghcr.io/my-org/my-app:latest'
                }
            }
        }
    }
}
```

---

## **5. Jenkins Configuration as Code (JCasC)**

Declaratively manage Jenkins configuration via version-controlled YAML (`jenkins.yaml`):

```yaml
jenkins:
  systemMessage: "Managed by Infrastructure as Code (JCasC)"
  numExecutors: 0 # Controller does not execute builds directly
  mode: EXCLUSIVE
  securityRealm:
    local:
      allowsSignup: false
      users:
        - id: "admin"
          password: "${ADMIN_PASSWORD}"
  authorizationStrategy:
    roleBased:
      roles:
        global:
          - name: "admin"
            description: "Jenkins administrators"
            permissions:
              - "Overall/Administer"
            assignments:
              - "admin"

security:
  crumbIssuer:
    standard:
      excludeClientIPFromCrumb: false # Strict CSRF Protection

unclassified:
  location:
    url: "https://jenkins.example.com/"
    adminAddress: "devops-admin@example.com"
```

---

## **6. Multibranch Pipelines & GitHub Webhooks**

* **Multibranch Pipeline**: Automatically creates and removes Jenkins jobs for every branch or Pull Request containing a `Jenkinsfile`.
* **Webhook URL**: Configure GitHub repository webhooks to trigger instant builds:
  ```plaintext
  Payload URL: https://jenkins.example.com/github-webhook/
  Content type: application/json
  Events: Push, Pull Request
  ```

---

## **7. Backup & Disaster Recovery**

Back up `JENKINS_HOME` while omitting temporary caches and build workspaces:

```bash
# Automated backup script
tar -czvf jenkins_backup_$(date +%F).tar.gz \
  --exclude="var/jenkins_home/workspace" \
  --exclude="var/jenkins_home/caches" \
  --exclude="var/jenkins_home/war" \
  /var/jenkins_home/
```


## **Hidden, Rare & Jenkins Admin Rescue Commands**

```bash
# Remote diagnostics via jenkins-cli.jar
# validate Jenkinsfile syntax without queueing a build
java -jar jenkins-cli.jar -s https://jenkins.internal/ -auth user:$TOKEN declarative-linter < Jenkinsfile
# drain active builds cleanly before restarting Jenkins controller
java -jar jenkins-cli.jar -s https://jenkins.internal/ -auth user:$TOKEN safe-restart
# flag plugins with pending updates quickly
java -jar jenkins-cli.jar -s https://jenkins.internal/ -auth user:$TOKEN list-plugins | grep -v ')\s*$'
# verify active API token permissions & authorities
java -jar jenkins-cli.jar -s https://jenkins.internal/ -auth user:$TOKEN who-am-i

# Stuck queue & Script Console forensics
# inspect queued jobs
curl -s -u user:$TOKEN https://jenkins.internal/queue/api/json | jq '.items[].task.name'
# spot offline or disk-full agents immediately
curl -s -u user:$TOKEN https://jenkins.internal/computer/api/json | jq '.computer[] | {name: .displayName, offline: .offline}'
```

---

## **Learning Resources**

* 🔗 [Official Jenkins Documentation](https://www.jenkins.io/doc/)
* 📦 [Jenkins Plugin Index](https://plugins.jenkins.io/)
* 📜 [Jenkins Pipeline Syntax Reference](https://www.jenkins.io/doc/book/pipeline/syntax/)

---

## **8. End-to-End CI/CD Pipeline — Maven, SonarQube, Trivy, Amazon ECR & EKS**

This example follows a complete application delivery flow: checkout source, build the Maven application, run code and filesystem scans, build and scan a Docker image, push it to Amazon ECR, deploy it to Amazon EKS, and verify the rollout.

### Pipeline Flow

1. **Checkout Source** — clone the application repository from Git.
2. **Maven Build** — package the application and produce the JAR.
3. **SonarQube Scan** — run static code analysis.
4. **Trivy File Scan** — scan the source workspace for vulnerabilities and misconfigurations.
5. **Docker Build** — build and tag the application image.
6. **Trivy Image Scan** — scan the built image for OS and application dependency vulnerabilities.
7. **Push Image to Amazon ECR** — authenticate, tag, and push the image.
8. **Deploy to Amazon EKS** — update the Kubernetes deployment with the new image.
9. **Verify Deployment** — wait for rollout completion and inspect pods and services.
10. **Post Actions** — send build status notifications and clean the workspace.

### Jenkinsfile Template

Replace the repository URL, AWS account ID, cluster, namespace, deployment, and container values with those from your environment. Configure the required Jenkins credentials and tools before running this pipeline.

```groovy
pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 60, unit: 'MINUTES')
    }

    environment {
        // AWS and ECR configuration
        AWS_REGION       = 'us-east-1'
        AWS_ACCOUNT_ID   = '123456789012'
        EKS_CLUSTER      = 'dev-eks-cluster'
        ECR_REPOSITORY   = 'springboot-app'
        ECR_REGISTRY     = "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
        ECR_IMAGE        = "${ECR_REGISTRY}/${ECR_REPOSITORY}"

        // Application and Kubernetes configuration
        APP_NAME         = 'springboot-app'
        IMAGE_TAG        = "v1.0.${BUILD_NUMBER}"
        K8S_NAMESPACE    = 'default'
        K8S_DEPLOYMENT   = 'springboot-app'
        K8S_CONTAINER    = 'springboot-app'
    }

    stages {
        stage('1. Checkout Source') {
            steps {
                git branch: 'main',
                    credentialsId: 'github-creds',
                    url: 'https://github.com/username/repository.git'
            }
        }

        stage('2. Maven Build') {
            steps {
                echo 'Building the application with Maven'
                sh 'mvn clean package -DskipTests'
            }
        }

        stage('3. SonarQube Scan') {
            steps {
                echo 'Running SonarQube analysis'
                withSonarQubeEnv('SonarQube') {
                    sh 'mvn sonar:sonar'
                }
            }
        }

        stage('4. Trivy File Scan') {
            steps {
                echo 'Scanning project files with Trivy'
                sh 'trivy fs --exit-code 1 --severity HIGH,CRITICAL .'
            }
        }

        stage('5. Docker Build') {
            steps {
                echo 'Building Docker image'
                sh '''
                    docker build -t "${ECR_IMAGE}:${IMAGE_TAG}" .
                '''
            }
        }

        stage('6. Trivy Image Scan') {
            steps {
                echo 'Scanning Docker image with Trivy'
                sh '''
                    trivy image --exit-code 1 --severity HIGH,CRITICAL "${ECR_IMAGE}:${IMAGE_TAG}"
                '''
            }
        }

        stage('7. Push Image to Amazon ECR') {
            steps {
                echo 'Pushing Docker image to Amazon ECR'
                withCredentials([[
                    $class: 'AmazonWebServicesCredentialsBinding',
                    credentialsId: 'aws-creds'
                ]]) {
                    sh '''
                        aws ecr get-login-password --region "${AWS_REGION}" |
                            docker login --username AWS --password-stdin "${ECR_REGISTRY}"

                        aws ecr describe-repositories \
                            --repository-names "${ECR_REPOSITORY}" \
                            --region "${AWS_REGION}" >/dev/null

                        docker push "${ECR_IMAGE}:${IMAGE_TAG}"
                    '''
                }
            }
        }

        stage('8. Deploy to Amazon EKS') {
            steps {
                echo 'Deploying to Amazon EKS'
                withCredentials([[
                    $class: 'AmazonWebServicesCredentialsBinding',
                    credentialsId: 'aws-creds'
                ]]) {
                    sh '''
                        aws eks update-kubeconfig \
                            --region "${AWS_REGION}" \
                            --name "${EKS_CLUSTER}"

                        kubectl set image \
                            deployment/"${K8S_DEPLOYMENT}" \
                            "${K8S_CONTAINER}"="${ECR_IMAGE}:${IMAGE_TAG}" \
                            --namespace "${K8S_NAMESPACE}"
                    '''
                }
            }
        }

        stage('9. Verify Deployment') {
            steps {
                echo 'Verifying deployment rollout'
                sh '''
                    kubectl rollout status \
                        deployment/"${K8S_DEPLOYMENT}" \
                        --namespace "${K8S_NAMESPACE}" \
                        --timeout=120s

                    kubectl get pods --namespace "${K8S_NAMESPACE}"
                    kubectl get services --namespace "${K8S_NAMESPACE}"
                '''
            }
        }
    }

    post {
        success {
            echo "Deployment successful: ${ECR_IMAGE}:${IMAGE_TAG}"
            mail to: 'chall@gmail.com',
                subject: "SUCCESS: ${JOB_NAME} #${BUILD_NUMBER}",
                body: "Deployment succeeded. Build URL: ${BUILD_URL}"
        }

        failure {
            echo 'Pipeline failed. Check the stage logs for details.'
            mail to: 'chall@gmail.com',
                subject: "FAILURE: ${JOB_NAME} #${BUILD_NUMBER}",
                body: "Pipeline failed. Check the build: ${BUILD_URL}"
        }

        always {
            cleanWs()
        }
    }
}
```

### Required Jenkins Configuration

| Requirement | Configuration |
| --- | --- |
| Git access | Jenkins credential ID `github-creds`; update the repository URL and branch |
| AWS authentication | Jenkins AWS credential ID `aws-creds`; install the AWS Credentials plugin |
| SonarQube | Configure a Jenkins SonarQube installation named `SonarQube`; install the SonarQube Scanner for Jenkins plugin |
| Build tools | JDK and Maven available on the agent |
| Container tools | Docker CLI and a working Docker daemon available to the agent |
| Security scanner | Trivy installed on the agent |
| AWS CLI | AWS CLI installed on the agent |
| Kubernetes access | kubectl installed; the AWS identity must be authorized to access the EKS cluster |
| Notifications | Jenkins Mailer plugin and SMTP settings configured for the `mail` step |
| ECR repository | `springboot-app` repository must already exist in the selected AWS account and region |
| Kubernetes resources | Deployment and container names must match `K8S_DEPLOYMENT` and `K8S_CONTAINER` |

### Important Notes

- **Build agent:** This example uses `agent any`. The selected agent must have Maven, a JDK, Docker, Trivy, AWS CLI, and kubectl installed and configured.
- **Maven tests:** `-DskipTests` skips test execution. Remove it when tests should run as part of the build.
- **SonarQube quality gate:** The scan submits analysis. To make the pipeline wait for and enforce a quality gate, configure a webhook from SonarQube to Jenkins and add a `waitForQualityGate abortPipeline: true` step after the scan.
- **Trivy policy:** Both scans fail the pipeline when HIGH or CRITICAL findings are detected. Adjust the severity and exit-code policy to match your organization's vulnerability-management process.
- **ECR permissions:** The AWS identity needs permission to authenticate to ECR and push images, including the relevant upload, layer, and image operations. The ECR repository must exist before the push stage.
- **EKS permissions:** The AWS identity needs permission to describe the EKS cluster and be authorized by the cluster's access configuration or Kubernetes RBAC to update and inspect the target deployment.
- **Kubernetes deployment:** The target Deployment and container must already exist. The cluster's nodes must be able to pull the pushed ECR image.
- **Secrets:** Store credentials in Jenkins Credentials. Do not hardcode AWS keys, Git tokens, passwords, or other secrets in the Jenkinsfile.
- **Production use:** Add an approval gate and environment-specific configuration before deploying to production. Consider pinning build tools and scanner versions for reproducibility.
