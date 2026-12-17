import React, { ComponentPropsWithoutRef, useId, useState } from 'react';
import { FormField } from './FormField';
import { Input } from '../ui/input';
import { FieldError } from 'react-hook-form';
import { Button } from '../ui/button';
import { Eye, EyeOff } from 'lucide-react';

interface InputFieldProps extends ComponentPropsWithoutRef<'input'> {
    label: string;
    placeholder: string;
    type: string;
    enable?: boolean;
    errors?: FieldError;
    description?: string;
    className?: string;
}

export const InputField = ({
    label,
    placeholder,
    type = 'text',
    enable,
    errors,
    description,
    className,
    ...props
}: InputFieldProps) => {
    const [showPassword, setShowPassword] = useState(false);
    const generatedId = useId();
    const inputId = props.id ?? `input-${generatedId}`;
    const errorId = `${inputId}-error`;
    const isPassword = type === 'password';
    const inputType = isPassword && showPassword ? 'text' : type;
    return (
        <FormField label={label} error={errors?.message} className={className} description={description} >
            <Input
                {...props}
                id={inputId}
                type={inputType}
                className="h-10"
                placeholder={placeholder}
                aria-invalid={Boolean(errors)}
                aria-describedby={errors ? errorId : undefined}
            />
             {isPassword && (
                    <Input>
                        <Button
                            onClick={() => setShowPassword(!showPassword)}
                            type="button"
                            variant="outline"
                            className="cursor-pointer"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                            {showPassword ? <EyeOff /> : <Eye /> }
                        </Button>
                    </Input>
                )}
        </FormField>
    );
};
