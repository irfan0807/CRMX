from openai import AsyncOpenAI
from anthropic import AsyncAnthropic
from typing import Optional, List, Dict, Any
import logging
import json

from app.config import settings

logger = logging.getLogger(__name__)


class LLMService:
    """Service for interacting with LLM providers."""
    
    def __init__(self):
        self.openai_client = AsyncOpenAI(api_key=settings.openai_api_key) if settings.openai_api_key else None
        self.anthropic_client = AsyncAnthropic(api_key=settings.anthropic_api_key) if settings.anthropic_api_key else None
        self.default_model = settings.default_model
        self.max_tokens = settings.max_tokens
        self.temperature = settings.temperature
    
    async def generate_sql(
        self,
        natural_query: str,
        schema_context: str,
        tenant_id: str,
    ) -> Dict[str, Any]:
        """Generate SQL from natural language query."""
        
        system_prompt = """You are an expert SQL analyst for a Human Resources Management System.
        Your task is to convert natural language questions into valid PostgreSQL queries.
        
        Important rules:
        1. Always filter by tenant_id to ensure data isolation
        2. Use proper JOINs when accessing related tables
        3. Return only the SQL query, no explanations
        4. Use parameterized queries where appropriate
        5. Optimize for performance
        
        Database Schema:
        {schema}
        """
        
        user_prompt = f"""Convert this question to SQL:
        Question: {natural_query}
        Tenant ID: {tenant_id}
        
        Return a JSON object with:
        - "sql": the generated SQL query
        - "explanation": brief explanation of what the query does
        - "visualization_type": suggested visualization (number, bar_chart, line_chart, pie_chart, table)
        """
        
        response = await self._call_llm(
            system_prompt.format(schema=schema_context),
            user_prompt,
        )
        
        try:
            return json.loads(response)
        except json.JSONDecodeError:
            return {
                "sql": response,
                "explanation": "Generated SQL query",
                "visualization_type": "table"
            }
    
    async def generate_insights(
        self,
        data: Dict[str, Any],
        context: str,
    ) -> List[str]:
        """Generate insights from data."""
        
        system_prompt = """You are an HR analytics expert. Analyze the provided data and generate 
        actionable insights. Focus on:
        1. Key trends and patterns
        2. Anomalies or areas of concern
        3. Opportunities for improvement
        4. Comparisons to industry benchmarks where applicable
        
        Be specific and data-driven in your insights."""
        
        user_prompt = f"""Analyze this HR data and provide insights:
        
        Context: {context}
        
        Data:
        {json.dumps(data, indent=2)}
        
        Provide 3-5 key insights as a JSON array of strings."""
        
        response = await self._call_llm(system_prompt, user_prompt)
        
        try:
            return json.loads(response)
        except json.JSONDecodeError:
            return [response]
    
    async def generate_recommendations(
        self,
        analysis_type: str,
        metrics: Dict[str, Any],
        insights: List[str],
    ) -> List[str]:
        """Generate recommendations based on analysis."""
        
        system_prompt = """You are an HR strategy consultant. Based on the analysis and insights,
        provide actionable recommendations that can improve organizational performance.
        
        Consider:
        1. Quick wins that can be implemented immediately
        2. Medium-term strategic initiatives
        3. Long-term structural changes
        4. Resource requirements and potential ROI"""
        
        user_prompt = f"""Based on this {analysis_type} analysis, provide recommendations:
        
        Key Metrics:
        {json.dumps(metrics, indent=2)}
        
        Insights:
        {json.dumps(insights, indent=2)}
        
        Provide 3-5 specific recommendations as a JSON array of strings."""
        
        response = await self._call_llm(system_prompt, user_prompt)
        
        try:
            return json.loads(response)
        except json.JSONDecodeError:
            return [response]
    
    async def answer_question(
        self,
        question: str,
        data: Any,
        context: Optional[str] = None,
    ) -> str:
        """Generate a natural language answer to a question based on data."""
        
        system_prompt = """You are a helpful HR assistant. Answer questions based on the 
        provided data in a clear, concise, and professional manner.
        
        Guidelines:
        1. Be specific and cite the data
        2. Use natural language, not technical jargon
        3. If the data doesn't fully answer the question, acknowledge limitations
        4. Provide context when helpful"""
        
        user_prompt = f"""Question: {question}
        
        {f'Context: {context}' if context else ''}
        
        Data:
        {json.dumps(data, indent=2) if isinstance(data, (dict, list)) else str(data)}
        
        Provide a clear, natural language answer."""
        
        return await self._call_llm(system_prompt, user_prompt)
    
    async def predict_trends(
        self,
        historical_data: List[Dict[str, Any]],
        prediction_type: str,
        horizon_days: int,
    ) -> Dict[str, Any]:
        """Generate predictions based on historical data."""
        
        system_prompt = """You are an HR predictive analytics expert. Based on historical data,
        provide predictions and forecasts.
        
        Consider:
        1. Historical trends and patterns
        2. Seasonality factors
        3. External factors that might influence predictions
        4. Confidence levels for predictions"""
        
        user_prompt = f"""Analyze this historical data and provide {prediction_type} predictions 
        for the next {horizon_days} days:
        
        Historical Data:
        {json.dumps(historical_data[-50:], indent=2)}  # Last 50 data points
        
        Return a JSON object with:
        - "predictions": array of predicted values with dates
        - "confidence_score": 0-1 confidence level
        - "factors": array of factors influencing the prediction
        - "methodology": brief description of the approach"""
        
        response = await self._call_llm(system_prompt, user_prompt)
        
        try:
            return json.loads(response)
        except json.JSONDecodeError:
            return {
                "predictions": [],
                "confidence_score": 0.5,
                "factors": ["Unable to parse prediction"],
                "methodology": "LLM-based prediction"
            }
    
    async def _call_llm(
        self,
        system_prompt: str,
        user_prompt: str,
        model: Optional[str] = None,
    ) -> str:
        """Call the LLM provider."""
        
        model = model or self.default_model
        
        # Try OpenAI first
        if self.openai_client and (model.startswith("gpt") or not self.anthropic_client):
            try:
                response = await self.openai_client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt}
                    ],
                    max_tokens=self.max_tokens,
                    temperature=self.temperature,
                )
                return response.choices[0].message.content
            except Exception as e:
                logger.error(f"OpenAI API error: {e}")
                if not self.anthropic_client:
                    raise
        
        # Fall back to Anthropic
        if self.anthropic_client:
            try:
                response = await self.anthropic_client.messages.create(
                    model="claude-3-opus-20240229" if "gpt-4" in model else "claude-3-sonnet-20240229",
                    max_tokens=self.max_tokens,
                    system=system_prompt,
                    messages=[
                        {"role": "user", "content": user_prompt}
                    ],
                )
                return response.content[0].text
            except Exception as e:
                logger.error(f"Anthropic API error: {e}")
                raise
        
        raise ValueError("No LLM provider configured")


# Singleton instance
llm_service = LLMService()
