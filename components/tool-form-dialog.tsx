"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORIES, CATEGORY_LABELS, CONDITIONS, CONDITION_LABELS, LIMITS } from "@/convex/model";
import { useCreateTool, useUpdateTool, type ToolRow } from "@/hooks/use-tools";

// Mirrors cleanToolFields in convex/tools.ts so most mistakes never reach the server.
const toolSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the tool a name.")
    .max(LIMITS.toolNameMax, `Keep the name under ${LIMITS.toolNameMax} characters.`),
  category: z.enum(CATEGORIES, "Pick a category."),
  condition: z.enum(CONDITIONS, "Pick a condition."),
  description: z
    .string()
    .trim()
    .max(LIMITS.toolDescriptionMax, `Keep the description under ${LIMITS.toolDescriptionMax} characters.`),
});
type ToolInput = z.input<typeof toolSchema>;

export function ToolFormDialog({
  tool,
  open,
  onOpenChange,
}: {
  tool?: ToolRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{tool ? "Edit listing" : "New listing"}</DialogTitle>
          <DialogDescription>Neighbors see the name, category, condition and description.</DialogDescription>
        </DialogHeader>
        {open && <ToolForm key={tool?._id ?? "new"} tool={tool} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ToolForm({ tool, onDone }: { tool?: ToolRow; onDone: () => void }) {
  const createTool = useCreateTool();
  const updateTool = useUpdateTool();
  const form = useForm<ToolInput, unknown, z.output<typeof toolSchema>>({
    resolver: zodResolver(toolSchema),
    defaultValues: tool
      ? { name: tool.name, category: tool.category, condition: tool.condition, description: tool.description }
      : { name: "", description: "" },
  });
  const descriptionLength = useWatch({ control: form.control, name: "description" })?.length ?? 0;
  const saving = createTool.isPending || updateTool.isPending;

  function onSubmit(values: z.output<typeof toolSchema>) {
    const done = (message: string) => () => {
      toast.success(message);
      onDone();
    };
    if (tool) updateTool.mutate({ toolId: tool._id, ...values }, { onSuccess: done("Listing updated") });
    else createTool.mutate(values, { onSuccess: done("Listing created") });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input autoFocus placeholder="Cordless drill" maxLength={LIMITS.toolNameMax} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-2 gap-3">
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category</FormLabel>
                <Select value={field.value ?? ""} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {CATEGORY_LABELS[category]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="condition"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Condition</FormLabel>
                <Select value={field.value ?? ""} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {CONDITIONS.map((condition) => (
                      <SelectItem key={condition} value={condition}>
                        {CONDITION_LABELS[condition]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Description
                <span className="ml-auto font-mono text-[11px] font-normal text-muted-foreground">
                  {descriptionLength}/{LIMITS.toolDescriptionMax}
                </span>
              </FormLabel>
              <FormControl>
                <Textarea
                  rows={3}
                  placeholder="What's included, and anything a borrower should know."
                  maxLength={LIMITS.toolDescriptionMax}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {tool ? "Save changes" : "Create listing"}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}
